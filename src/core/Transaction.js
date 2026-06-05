const { hashObject } = require('../crypto/hash');
const { signData, verifySignature } = require('../crypto/keyPair');
const { COINBASE_TX_ID } = require('../config');

let coinbaseNonce = 0;

/** @see tests/unit/core/Transaction*.test.js */
class Transaction {
  constructor(inputs = [], outputs = [], timestamp = Date.now()) {
    this.inputs = inputs;
    this.outputs = outputs;
    this.timestamp = timestamp;
    this.signatures = {};
    this.id = this.calculateId();
  }

  static coinbase(recipientAddress, amount, timestamp = Date.now()) {
    const tx = new Transaction(
      [{ txId: COINBASE_TX_ID, outputIndex: -1, nonce: coinbaseNonce++ }],
      [{ address: recipientAddress, amount }],
      timestamp
    );
    tx.id = tx.calculateId();
    return tx;
  }

  static create(senderAddress, recipientAddress, amount, utxos, changeAddress) {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Amount must be positive');
    }

    const selected = [];
    let total = 0;
    for (const utxo of utxos) {
      if (utxo.address !== senderAddress) continue;
      selected.push(utxo);
      total += utxo.amount;
      if (total >= amount) break;
    }

    if (total < amount) {
      throw new Error('Insufficient balance');
    }

    const inputs = selected.map(({ txId, outputIndex }) => ({ txId, outputIndex }));
    const outputs = [{ address: recipientAddress, amount }];
    const change = total - amount;
    if (change > 0) {
      outputs.push({ address: changeAddress, amount: change });
    }

    return new Transaction(inputs, outputs);
  }

  calculateId() {
    return hashObject({
      inputs: this.inputs,
      outputs: this.outputs,
      timestamp: this.timestamp,
    });
  }

  getSigningPayload(inputIndex) {
    return hashObject({
      id: this.id,
      inputIndex,
    });
  }

  sign(privateKey, publicKey) {
    if (this.isCoinbase()) {
      throw new Error('Cannot sign coinbase');
    }

    this.signatures._publicKey = publicKey;
    this.inputs.forEach((_, index) => {
      this.signatures[index] = signData(privateKey, this.getSigningPayload(index));
    });
    return this;
  }

  verify() {
    if (this.isCoinbase()) return true;
    if (this.id !== this.calculateId() || !this.signatures._publicKey) return false;

    return this.inputs.every((_, index) => {
      const signature = this.signatures[index];
      return Boolean(
        signature &&
          verifySignature(
            this.signatures._publicKey,
            this.getSigningPayload(index),
            signature
          )
      );
    });
  }

  isCoinbase() {
    return this.inputs.length === 1 && this.inputs[0].txId === COINBASE_TX_ID;
  }

  spendFromSnapshot(utxoSnapshot) {
    return this.inputs
      .map((input) => utxoSnapshot.get(input.txId, input.outputIndex))
      .filter(Boolean);
  }

  toJSON() {
    return {
      id: this.id,
      inputs: this.inputs,
      outputs: this.outputs,
      timestamp: this.timestamp,
      signatures: this.signatures,
    };
  }

  static fromJSON(data) {
    const tx = new Transaction(data.inputs, data.outputs, data.timestamp);
    tx.id = data.id;
    tx.signatures = data.signatures || {};
    return tx;
  }
}

module.exports = { Transaction };
