const crypto = require('crypto');

/** @see tests/unit/crypto/keyPair.test.js */
function generateKeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'secp256k1',
    publicKeyEncoding: {
      type: 'spki',
      format: 'pem',
    },
    privateKeyEncoding: {
      type: 'pkcs8',
      format: 'pem',
    },
  });
  return {
    publicKey,
    privateKey,
  };
}

function signData(privateKey, data) {
  const payload = 
   typeof data === 'string' ? data : JSON.stringify(data);
  return crypto.sign('sha256',
                      Buffer.from(payload),
                      privateKey,
                      
  ).toString('hex');
}

function verifySignature(publicKey, data, signature) {
  const payload = typeof data === 'string' ? data : JSON.stringify(data);
  try {
    return crypto.verify(
      'sha256',
      Buffer.from(payload),
      publicKey,
      Buffer.from(signature, 'hex')
    );
  } catch {
    return false;
  }
}


function publicKeyFingerprint(publicKey) {
  return crypto.createHash('sha256').update(publicKey).digest('hex').slice(0, 16);
}

module.exports = { generateKeyPair, signData, verifySignature, publicKeyFingerprint };
