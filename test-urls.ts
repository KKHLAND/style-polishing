import https from 'https';

const urls = [
  'https://www.sen.go.kr/js/home/img/sen/common/logo.png',
  'https://www.sen.go.kr/images/common/logo.png',
  'https://www.sen.go.kr/resources/images/sen/common/logo.png',
  'https://www.sen.go.kr/viewer/skin/skin_01/html/images/logo.png',
  'https://www.sen.go.kr/assets/images/logo.png',
  'https://www.sen.go.kr/images/logo.png'
];

urls.forEach(url => {
  https.get(url, (res) => {
    console.log(url, res.statusCode);
  }).on('error', (e) => {
    console.error(url, e.message);
  });
});
