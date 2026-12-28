const { IncomingMessage, ServerResponse } = require('node:http');
const { Duplex } = require('node:stream');

// Exercise Express/Nest routing, pipes and HTTP serialization in memory.
// No TCP port, network access or external testing dependency is required.
function inMemoryRequest(app, method, path, body) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const socket = new Duplex({
      read() {},
      write(chunk, encoding, done) { chunks.push(Buffer.from(chunk)); done(); },
    });
    const req = new IncomingMessage(socket);
    req.method = method;
    req.url = path;
    req.httpVersion = '1.0';
    req.httpVersionMajor = 1;
    req.httpVersionMinor = 0;
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    req.headers = payload ? { 'content-type': 'application/json', 'content-length': String(payload.length) } : {};
    const res = new ServerResponse(req);
    res.useChunkedEncodingByDefault = false;
    res.assignSocket(socket);
    const timeout = setTimeout(() => {
      socket.destroy();
      reject(new Error('In-memory request timed out: ' + method + ' ' + path));
    }, 5000);
    res.on('error', error => { clearTimeout(timeout); reject(error); });
    res.on('finish', () => {
      clearTimeout(timeout);
      try {
        const raw = Buffer.concat(chunks);
        const text = raw.subarray(raw.indexOf('\r\n\r\n') + 4).toString();
        resolve({ status: res.statusCode, body: text ? JSON.parse(text) : undefined,
          headers: { get: name => res.getHeader(name) } });
      } catch (error) { reject(error); }
      finally { socket.destroy(); }
    });
    try {
      app.getHttpAdapter().getInstance()(req, res);
      if (payload) req.push(payload);
      req.complete = true;
      req.push(null);
    } catch (error) { clearTimeout(timeout); reject(error); }
  });
}
module.exports = { inMemoryRequest };
