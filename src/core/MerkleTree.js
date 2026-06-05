const { hashObject } = require('../crypto/hash');

/** @see tests/unit/core/MerkleTree.test.js */
class MerkleTree {
  constructor(leaves = []) {
    this.leaves = leaves.map((leaf) => hashObject(leaf));
    this.levels = this.leaves.length ? [this.leaves] : [];

    let current = this.leaves;
    while (current.length > 1) {
      const next = [];
      for (let i = 0; i < current.length; i += 2) {
        const left = current[i];
        const right = current[i + 1] || left;
        next.push(hashObject([left, right]));
      }
      this.levels.push(next);
      current = next;
    }

    this.root = current[0] || null;
  }

  getProof(index) {
    if (index < 0 || index >= this.leaves.length) return null;

    const proof = [];
    for (let level = 0; level < this.levels.length - 1; level++) {
      const nodes = this.levels[level];
      const isRight = index % 2 === 1;
      const siblingIndex = isRight ? index - 1 : index + 1;
      proof.push({
        hash: nodes[siblingIndex] || nodes[index],
        left: !isRight,
      });
      index = Math.floor(index / 2);
    }
    return proof;
  }

  static verify(leaf, proof, root) {
    if (!proof || !root) return false;

    let hash = hashObject(leaf);
    for (const step of proof) {
      hash = step.left
        ? hashObject([hash, step.hash])
        : hashObject([step.hash, hash]);
    }
    return hash === root;
  }
}

module.exports = { MerkleTree };
