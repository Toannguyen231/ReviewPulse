const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '../chrome-extension', name), 'utf8');
const context = vm.createContext({ URL });
vm.runInContext(read('page_guard.js'), context);

test('Only actual supported product paths permit scanning', () => {
  for (const url of [
    'https://shopee.vn/Ao-polo-i.123.456',
    'https://shopee.vn/product/123/456?x=1',
    'https://www.lazada.vn/products/ao-i123-s456.html',
    'https://tiki.vn/ao-p123.html',
    'https://www.tiktok.com/shop/product/123456',
  ]) assert.equal(context.reviewPulseProductPage(url), true, url);
  for (const url of [
    'https://accounts.google.com/v3/signin/accountchooser',
    'https://shopee.vn/', 'https://shopee.vn/search?keyword=ao',
    'https://shopee.vn/shop/123', 'https://shopee.vn/buyer/login',
    'https://lazada.vn/', 'https://tiki.vn/', 'https://www.tiktok.com/',
    'https://shopee.vn.attacker.example/ao-i.123.456',
    'https://accounts.shopee.vn/product/123/456',
    'http://shopee.vn/product/123/456', 'chrome://extensions',
  ]) assert.equal(context.reviewPulseProductPage(url), false, url);
});

test('Direct injection on unrelated pages stops before reading document text', () => {
  for (const file of ['extractor.js', 'collector_widget.js']) {
    const page = vm.createContext({
      URL, window: { location: { href: 'https://accounts.google.com/' } },
      get document() { throw new Error('Document must not be read'); },
    });
    vm.runInContext(read('page_guard.js'), page);
    assert.throws(() => vm.runInContext(read(file), page), /trang chi tiết sản phẩm/);
  }
});
