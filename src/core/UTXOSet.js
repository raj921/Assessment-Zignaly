/** @see tests/unit/core/UTXOSet.test.js */
class UTXOSet {
  constructor() {
    this.utxos = new Map();
  }

  static key(txId, outputIndex) {
    return `${txId}:${outputIndex}`;
  }

  get(txId, outputIndex) {
    return this.utxos.get(UTXOSet.key(txId, outputIndex));
  }

  add(tx) {
    tx.outputs.forEach((output, outputIndex) => {
      const key = UTXOSet.key(tx.id, outputIndex);
      if (this.utxos.has(key)) {
        throw new Error(`UTXO ${key} already exists`);
      }
      this.utxos.set(key, {
        txId: tx.id,
        outputIndex,
        address: output.address,
        amount: output.amount,
      });
    });
  }

  spend(tx) {
    for (const input of tx.inputs) {
      const key = UTXOSet.key(input.txId, input.outputIndex);
      if (!this.utxos.has(key)) {
        throw new Error(`UTXO ${key} not found`);
      }
      this.utxos.delete(key);
    }
  }

  applyTransaction(tx) {
    if (!tx.isCoinbase()) this.spend(tx);
    this.add(tx);
  }

  applyBlock(transactions) {
    transactions.forEach((tx) => this.applyTransaction(tx));
  }

  getBalance(address) {
    let balance = 0;
    for (const utxo of this.utxos.values()) {
      if (utxo.address === address) balance += utxo.amount;
    }
    return balance;
  }

  getUnspentForAddress(address) {
    return [...this.utxos.values()].filter((utxo) => utxo.address === address);
  }

  has(txId, outputIndex) {
    return this.utxos.has(UTXOSet.key(txId, outputIndex));
  }

  clone() {
    return UTXOSet.fromJSON(this.toJSON());
  }

  toJSON() {
    return [...this.utxos.entries()].map(([key, value]) => [key, { ...value }]);
  }

  static fromJSON(entries = []) {
    const set = new UTXOSet();
    set.utxos = new Map(entries.map(([key, value]) => [key, { ...value }]));
    return set;
  }
}

module.exports = { UTXOSet };
