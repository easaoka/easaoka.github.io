const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const files = new Map([
  ['/index.html', 'text/html'],
  ['/css/style.css', 'text/css'],
  ['/js/script.js', 'text/javascript'],
  ['/swim.html', 'text/html'],
  ['/race.html', 'text/html'],
  ['/css/race.css', 'text/css'],
  ['/js/race.js', 'text/javascript'],
  ['/css/swim.css', 'text/css'],
  ['/js/swim.js', 'text/javascript'],
  ['/swimmer.svg', 'image/svg+xml'],
]);

http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  const file = url === '/' ? '/index.html' : url;
  if (!files.has(file)) {
    return res.writeHead(404).end();
  }
  fs.readFile(path.join(__dirname, file), (err, data) => {
    if (err) return res.writeHead(500).end('Cannot read file');
    res.writeHead(200, {'Content-Type': files.get(file) + '; charset=utf-8', 'Cache-Control': 'no-store'});
    res.end(data);
  });
}).listen(5173, '127.0.0.1', () => console.log('http://127.0.0.1:5173/'));
