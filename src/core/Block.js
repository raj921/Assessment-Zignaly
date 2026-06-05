const { hashObject, meetsDifficulty } = require('../crypto/hash');
const { Transaction } = require('./Transaction');
const { MerkleTree } = require('./MerkleTree');

/** @see tests/unit/core/Block*.test.js */
class Block {
  constructor(
    index,
    timestamp,
    transactions,
    previousHash,
    nonce = 0,
    difficulty = 2,
    hash = null
  ) {
    this.index = index;
    this.timestamp = timestamp;
    this.transactions = transactions;
    this.previousHash = previousHash;
    this.nonce = nonce;
    this.difficulty = difficulty;
    this.merkleRoot = this.computeMerkleRoot();
    this.hash = hash || this.calculateHash();
  }

  computeMerkleRoot() {
    this.merkleRoot = new MerkleTree(this.transactions.map((tx) => tx.id)).root;
    return this.merkleRoot;
  }

  calculateHash() {
    return hashObject({
      index: this.index,
      timestamp: this.timestamp,
      previousHash: this.previousHash,
      nonce: this.nonce,
      difficulty: this.difficulty,
      merkleRoot: this.merkleRoot,
    });
  }

  mine() {
    this.computeMerkleRoot();
    do {
      this.hash = this.calculateHash();
      if (meetsDifficulty(this.hash, this.difficulty)) return this.hash;
      this.nonce++;
    } while (true);
  }

  isValid(previousBlock) {
    if (previousBlock) {
      if (this.index !== previousBlock.index + 1) return false;
      if (this.previousHash !== previousBlock.hash) return false;
    } else if (this.index === 0 && this.previousHash !== '0') {
      return false;
    }

    const expectedRoot = new MerkleTree(this.transactions.map((tx) => tx.id)).root;
    return (
      this.merkleRoot === expectedRoot &&
      this.calculateHash() === this.hash &&
      meetsDifficulty(this.hash, this.difficulty)
    );
  }

  toJSON() {
    return {
      index: this.index,
      timestamp: this.timestamp,
      transactions: this.transactions.map((tx) => tx.toJSON()),
      previousHash: this.previousHash,
      nonce: this.nonce,
      difficulty: this.difficulty,
      merkleRoot: this.merkleRoot,
      hash: this.hash,
    };
  }

  static fromJSON(data) {
    const block = new Block(
      data.index,
      data.timestamp,
      data.transactions.map((tx) => Transaction.fromJSON(tx)),
      data.previousHash,
      data.nonce,
      data.difficulty,
      data.hash
    );
    block.merkleRoot = data.merkleRoot;
    return block;
  }
}

function createGenesisBlock(coinbaseTx, difficulty = 2) {
  const block = new Block(0, Date.now(), [coinbaseTx], '0', 0, difficulty);
  block.mine();
  return block;
}

module.exports = { Block, createGenesisBlock };
