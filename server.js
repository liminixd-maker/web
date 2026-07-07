const http = require('http');
const fs = require('fs');
const path = require('path');

const root = __dirname;
const videosDir = path.join(root, 'videos');

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogg': 'video/ogg',
  '.m4v': 'video/x-m4v'
};

function listVideos() {
  return fs.readdirSync(videosDir)
    .filter((file) => /\.(mp4|webm|ogg|m4v)$/i.test(file))
    .sort();
}

function parseRange(range, totalSize) {
  if (!range || !range.startsWith('bytes=')) return null;

  const [startPart, endPart] = range.replace('bytes=', '').split('-');
  let start = parseInt(startPart, 10);
  let end = endPart ? parseInt(endPart, 10) : totalSize - 1;

  if (Number.isNaN(start) || start < 0) return null;
  if (Number.isNaN(end) || end >= totalSize) end = totalSize - 1;
  if (start > end) return null;

  return { start, end };
}

function serveFile(res, filePath, stats) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = mimeTypes[ext] || 'application/octet-stream';
  const totalSize = stats.size;
  const rangeHeader = res.req.headers.range;

  if (rangeHeader) {
    const range = parseRange(rangeHeader, totalSize);
    if (!range) {
      res.writeHead(416, {
        'Content-Range': `bytes */${totalSize}`,
        'Accept-Ranges': 'bytes'
      });
      res.end();
      return;
    }

    const chunkSize = range.end - range.start + 1;
    res.writeHead(206, {
      'Content-Type': contentType,
      'Content-Length': chunkSize,
      'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${range.start}-${range.end}/${totalSize}`
    });

    fs.createReadStream(filePath, { start: range.start, end: range.end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': totalSize,
    'Accept-Ranges': 'bytes'
  });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  res.req = req;

  if (req.url === '/api/videos') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(listVideos()));
    return;
  }

  let requestPath = req.url === '/' ? '/index.html' : req.url;
  const parsedUrl = new URL(requestPath, 'http://localhost');
  const decodedPath = decodeURIComponent(parsedUrl.pathname);
  const filePath = path.join(root, decodedPath);

  if (!filePath.startsWith(root)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      if (decodedPath.startsWith('/videos/')) {
        const fileName = path.basename(decodedPath);
        const videoPath = path.join(videosDir, fileName);
        fs.stat(videoPath, (videoErr, videoStats) => {
          if (videoErr || !videoStats.isFile()) {
            res.writeHead(404);
            res.end('Not found');
            return;
          }

          serveFile(res, videoPath, videoStats);
        });
        return;
      }

      res.writeHead(404);
      res.end('Not found');
      return;
    }

    serveFile(res, filePath, stats);
  });
});

server.listen(3000, () => {
  console.log('Servidor listo en http://localhost:3000');
});
