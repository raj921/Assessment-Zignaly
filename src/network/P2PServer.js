const WebSocket = require('ws');
const { WebSocketServer } = WebSocket;
const { Block } = require('../core/Block');
const { Transaction } = require('../core/Transaction');

/** @see tests/network/p2p.test.js */
class P2PServer {
  constructor(blockchain, port) {
    this.blockchain = blockchain;
    this.port = port;
    this.sockets = [];
    this.server = null;
  }

  listen() {
    if (this.server) return this;

    this.server = new WebSocketServer({ port: this.port });
    this.server.on('connection', (socket) => this.connectSocket(socket));

    const close = this.server.close.bind(this.server);
    this.server.close = (callback) => {
      this.sockets.forEach((socket) => socket.terminate());
      close(callback);
    };
    return this;
  }

  connectSocket(socket) {
    if (!this.sockets.includes(socket)) this.sockets.push(socket);
    socket.on('message', (data) => this.handleMessage(socket, data));
    socket.on('close', () => {
      this.sockets = this.sockets.filter((item) => item !== socket);
    });
    socket.on('error', () => {});
    this.sendChain(socket);
    return socket;
  }

  connectToPeer(host, port) {
    const socket = new WebSocket(`ws://${host}:${port}`);
    socket.on('open', () => this.connectSocket(socket));
    socket.on('error', () => {});
    return socket;
  }

  handleMessage(socket, raw) {
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return false;
    }

    if (message.type === 'CHAIN') {
      const chain = (message.data.chain || message.data).map((block) =>
        Block.fromJSON(block)
      );
      return this.blockchain.replaceChain(chain);
    }

    if (message.type === 'TRANSACTION') {
      try {
        this.blockchain.addTransaction(Transaction.fromJSON(message.data));
        return true;
      } catch {
        return false;
      }
    }

    if (message.type === 'REQUEST_CHAIN') {
      this.sendChain(socket);
      return true;
    }
    return false;
  }

  broadcast(data) {
    const payload = typeof data === 'string' ? data : JSON.stringify(data);
    this.sockets.forEach((socket) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(payload);
    });
  }

  broadcastTransaction(transaction) {
    this.broadcast({ type: 'TRANSACTION', data: transaction.toJSON() });
  }

  broadcastChain() {
    this.broadcast({ type: 'CHAIN', data: this.blockchain.toJSON() });
  }

  sendChain(socket) {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(
        JSON.stringify({ type: 'CHAIN', data: this.blockchain.toJSON() })
      );
    }
  }
}

module.exports = { P2PServer };
