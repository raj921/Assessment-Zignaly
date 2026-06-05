const { Block, createGenesisBlock } = require('./Block');
const { Mempool } = require('./Mempool');
const { UTXOSet } = require('./UTXOSet');
const { Transaction } = require('./Transaction');
const { publicKeyFingerprint } = require('../crypto/keyPair');
const {
  MINING_REWARD,
  DIFFICULTY_ADJUSTMENT_INTERVAL,
  TARGET_BLOCK_TIME_MS,
} = require('../config');

/** @see tests/unit/core/Blockchain*.test.js and tests/integration/* */
class Blockchain {
  constructor(minerAddress, difficulty = 2) {
    this.difficulty = difficulty;
    this.mempool = new Mempool();
    this.utxoSet = new UTXOSet();

    const coinbase = Transaction.coinbase(minerAddress, MINING_REWARD);
    this.chain = [createGenesisBlock(coinbase, difficulty)];
    this.utxoSet.applyTransaction(coinbase);
  }

  getLatestBlock() {
    return this.chain[this.chain.length - 1];
  }

  getDifficultyForNextBlock() {
    const latest = this.getLatestBlock();
    if (
      latest.index === 0 ||
      latest.index % DIFFICULTY_ADJUSTMENT_INTERVAL !== 0
    ) {
      return latest.difficulty;
    }

    const start = this.chain[this.chain.length - 1 - DIFFICULTY_ADJUSTMENT_INTERVAL];
    if (!start) return latest.difficulty;

    const elapsed = latest.timestamp - start.timestamp;
    const target = DIFFICULTY_ADJUSTMENT_INTERVAL * TARGET_BLOCK_TIME_MS;
    if (elapsed < target / 2) return latest.difficulty + 1;
    if (elapsed > target * 2) return Math.max(1, latest.difficulty - 1);
    return latest.difficulty;
  }

  validateTransactionInContext(tx, utxoSnapshot = this.utxoSet) {
    if (tx.isCoinbase()) {
      return { valid: false, reason: 'Coinbase transaction is not allowed' };
    }
    if (!tx.inputs.length) {
      return { valid: false, reason: 'Transaction has no inputs' };
    }
    if (
      !tx.outputs.length ||
      tx.outputs.some(
        (output) =>
          !output.address || !Number.isFinite(output.amount) || output.amount <= 0
      )
    ) {
      return { valid: false, reason: 'Invalid transaction outputs' };
    }

    const ownerAddress = tx.signatures._publicKey
      ? publicKeyFingerprint(tx.signatures._publicKey)
      : null;
    const seen = new Set();
    let inputTotal = 0;

    for (const input of tx.inputs) {
      const key = UTXOSet.key(input.txId, input.outputIndex);
      if (seen.has(key)) {
        return { valid: false, reason: 'Referenced UTXO not found' };
      }
      seen.add(key);

      const utxo = utxoSnapshot.get(input.txId, input.outputIndex);
      if (!utxo) {
        return { valid: false, reason: 'Referenced UTXO not found' };
      }
      if (ownerAddress && utxo.address !== ownerAddress) {
        return { valid: false, reason: 'Input does not belong to signer' };
      }
      inputTotal += utxo.amount;
    }

    const outputTotal = tx.outputs.reduce((sum, output) => sum + output.amount, 0);
    if (outputTotal > inputTotal) {
      return { valid: false, reason: 'Outputs exceed inputs' };
    }
    if (!tx.verify()) {
      return { valid: false, reason: 'Invalid transaction signature' };
    }
    return { valid: true };
  }

  getUtxoSnapshotIncludingMempool(excludeTxId = null) {
    const snapshot = this.utxoSet.clone();
    for (const tx of this.mempool.getPending()) {
      if (tx.id !== excludeTxId) snapshot.applyTransaction(tx);
    }
    return snapshot;
  }

  addTransaction(transaction) {
    const snapshot = this.getUtxoSnapshotIncludingMempool(transaction.id);
    const result = this.validateTransactionInContext(transaction, snapshot);
    if (!result.valid) throw new Error(result.reason);
    this.mempool.add(transaction);
    return transaction;
  }

  minePendingTransactions(minerAddress) {
    const pending = this.mempool.getPending();
    const reward = Transaction.coinbase(minerAddress, MINING_REWARD);
    const block = new Block(
      this.chain.length,
      Date.now(),
      [reward, ...pending],
      this.getLatestBlock().hash,
      0,
      this.getDifficultyForNextBlock()
    );

    block.mine();
    this.chain.push(block);
    this.utxoSet.applyBlock(block.transactions);
    this.mempool.removeMany(pending.map((tx) => tx.id));
    return block;
  }

  isChainValid(chain = this.chain) {
    const blocks = Blockchain.normalizeChain(chain);
    if (!blocks.length || blocks[0].index !== 0) return false;

    const snapshot = new UTXOSet();
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      const previous = i > 0 ? blocks[i - 1] : null;
      if (!block.isValid(previous)) return false;

      const coinbases = block.transactions.filter((tx) => tx.isCoinbase());
      if (
        coinbases.length !== 1 ||
        !block.transactions[0].isCoinbase() ||
        coinbases[0].outputs.length !== 1 ||
        coinbases[0].outputs[0].amount !== MINING_REWARD
      ) {
        return false;
      }

      for (const tx of block.transactions) {
        if (tx.id !== tx.calculateId()) return false;
        if (!tx.isCoinbase()) {
          const result = this.validateTransactionInContext(tx, snapshot);
          if (!result.valid) return false;
        }
        try {
          snapshot.applyTransaction(tx);
        } catch {
          return false;
        }
      }
    }
    return true;
  }

  getBalance(address) {
    return this.utxoSet.getBalance(address);
  }

  replaceChain(newChain) {
    const blocks = Blockchain.normalizeChain(newChain);
    if (blocks.length <= this.chain.length || !this.isChainValid(blocks)) {
      return false;
    }

    this.chain = blocks;
    this.utxoSet = Blockchain.buildUtxoSet(blocks);
    this.mempool.clear();
    this.difficulty = this.getLatestBlock().difficulty;
    return true;
  }

  toJSON() {
    return {
      difficulty: this.difficulty,
      chain: this.chain.map((block) => block.toJSON()),
    };
  }

  static fromJSON(data, minerAddress) {
    const blocks = Blockchain.normalizeChain(data.chain || data);
    if (!blocks.length) {
      return new Blockchain(minerAddress, data.difficulty || 2);
    }

    const blockchain = Object.create(Blockchain.prototype);
    blockchain.chain = blocks;
    blockchain.difficulty = data.difficulty || blocks[blocks.length - 1].difficulty;
    blockchain.mempool = new Mempool();
    blockchain.utxoSet = Blockchain.buildUtxoSet(blocks);
    return blockchain;
  }

  static normalizeChain(chain) {
    if (!Array.isArray(chain)) return [];
    return chain.map((block) => (block instanceof Block ? block : Block.fromJSON(block)));
  }

  static buildUtxoSet(chain) {
    const set = new UTXOSet();
    chain.forEach((block) => set.applyBlock(block.transactions));
    return set;
  }
}

module.exports = { Blockchain };
