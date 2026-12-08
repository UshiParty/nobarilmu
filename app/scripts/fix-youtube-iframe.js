// Perbaikan react-native-youtube-iframe 2.4.1, dijalankan otomatis setelah `npm install` (postinstall).
// Masalah: prop `play` dikirim lewat webView.postMessage, yang tidak sampai ke pemutar YouTube di iOS,
// sehingga tombol putar/jeda di Ruang Nobar tidak berpengaruh (seekTo tetap jalan karena memakai
// injectJavaScript). Perbaikan: putar/jeda juga memakai injectJavaScript. Aman dijalankan berulang.
const fs = require('node:fs');
const path = require('node:path');

const base = path.join(__dirname, '..', 'node_modules', 'react-native-youtube-iframe');
const MARK = 'NobarIlmu patch';
const patches = [
  {
    file: 'lib/commonjs/YoutubeIframe.js',
    from: `  (0, _react.useEffect)(() => {
    if (play) {
      sendPostMessage('playVideo', {});
    } else {
      sendPostMessage('pauseVideo', {});
    }
  }, [play, sendPostMessage]);`,
    to: `  // ${MARK}: putar/jeda lewat injectJavaScript (postMessage tidak sampai ke pemutar di iOS).
  (0, _react.useEffect)(() => {
    if (!playerReady || !webViewRef.current) return;
    webViewRef.current.injectJavaScript(play ? _PlayerScripts.PLAYER_FUNCTIONS.playVideo : _PlayerScripts.PLAYER_FUNCTIONS.pauseVideo);
  }, [play, playerReady]);`,
  },
  {
    file: 'src/YoutubeIframe.js',
    from: `  useEffect(() => {
    if (play) {
      sendPostMessage('playVideo', {});
    } else {
      sendPostMessage('pauseVideo', {});
    }
  }, [play, sendPostMessage]);`,
    to: `  // ${MARK}: putar/jeda lewat injectJavaScript (postMessage tidak sampai ke pemutar di iOS).
  useEffect(() => {
    if (!playerReady || !webViewRef.current) return;
    webViewRef.current.injectJavaScript(play ? PLAYER_FUNCTIONS.playVideo : PLAYER_FUNCTIONS.pauseVideo);
  }, [play, playerReady]);`,
  },
];

for (const { file, from, to } of patches) {
  const p = path.join(base, file);
  if (!fs.existsSync(p)) continue;
  const src = fs.readFileSync(p, 'utf8');
  if (src.includes(MARK)) continue;
  if (!src.includes(from)) {
    console.warn(`[fix-youtube-iframe] pola tidak ditemukan di ${file} (versi library berubah?), dilewati`);
    continue;
  }
  fs.writeFileSync(p, src.replace(from, to));
  console.log(`[fix-youtube-iframe] ${file} diperbaiki`);
}
