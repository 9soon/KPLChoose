#!/usr/bin/env node
/**
 * KPL 板块监控 · 安卓模拟代理服务器 v1.3
 * 
 * 功能：在本地启动一个 HTTP 代理，将浏览器请求转发到开盘啦(KPL) API，
 * 并自动注入安卓设备请求头，绕过 KPL 对桌面/PC 端的封禁。
 * 
 * 使用方法：
 *   node server.js          # 默认端口 9527
 *   node server.js 8080     # 自定义端口
 * 
 * 然后在浏览器中打开 kpl1.7.html，页面会自动检测代理并切换到代理模式。
 */

var http = require('http');
var https = require('https');

// ========== 配置 ==========
var PORT = parseInt(process.argv[2]) || 9527;

// 安卓设备请求头（模拟开盘啦 APP）
var ANDROID_HEADERS = {
  'User-Agent': 'Dalvik/2.1.0 (Linux; U; Android 14; NOP-AN00 Build/HUAWEINOP-AN00)',
  'X-Requested-With': 'com.longhu.stock',
  'Accept': '*/*',
  'Accept-Language': 'zh-CN,zh;q=0.9',
  'Connection': 'close',
};

// KPL API - 默认使用 apphwhq（apphshhq DNS已失效）
var KPL_HOST = 'apphwhq.kaipanhong.com';
var KPL_BASE_PATH = '/w1/api/index.php';
var REQ_TIMEOUT = 20000;

// ========== 日志 ==========
function log(tag, msg) {
  var now = new Date();
  var ts = now.toTimeString().split(' ')[0];
  console.log('[' + ts + '] [' + tag + '] ' + msg);
}

// ========== 代理核心 ==========
function doProxy(targetUrl, extraHeaders, res) {
  var startTime = Date.now();
  
  // 解析URL
  var parsed;
  try {
    parsed = new URL(targetUrl);
  } catch(e) {
    log('ERR', 'URL解析失败: ' + targetUrl);
    sendJSON(res, 400, { error: 'invalid_url', message: e.message });
    return;
  }
  
  var isHttps = parsed.protocol === 'https:';
  var lib = isHttps ? https : http;
  
  // 构建请求头：安卓头 + Host
  var headers = {};
  for (var k in ANDROID_HEADERS) { headers[k] = ANDROID_HEADERS[k]; }
  for (var k in (extraHeaders || {})) { headers[k] = extraHeaders[k]; }
  headers['Host'] = parsed.hostname;
  
  var options = {
    hostname: parsed.hostname,
    port: parsed.port || (isHttps ? 443 : 80),
    path: parsed.pathname + parsed.search,
    method: 'GET',
    headers: headers,
    rejectUnauthorized: false,
    timeout: REQ_TIMEOUT,
  };
  
  log('PROXY', '-> ' + targetUrl.substring(0, 100));
  
  var proxyReq = lib.request(options, function(proxyRes) {
    var elapsed = Date.now() - startTime;
    
    // 直接管道转发，避免内存问题
    setCorsHeaders(res);
    // 透传关键响应头
    var resHeaders = {
      'Content-Type': proxyRes.headers['content-type'] || 'application/json; charset=utf-8',
    };
    // 如果响应有编码，移除它（我们直接透传原始内容）
    res.writeHead(proxyRes.statusCode, resHeaders);
    
    proxyRes.pipe(res);
    
    proxyRes.on('end', function() {
      log('PROXY', '<- ' + proxyRes.statusCode + ' (' + elapsed + 'ms) ' + parsed.hostname);
    });
    
    proxyRes.on('error', function(e) {
      log('ERR', '响应流错误: ' + e.message);
    });
  });
  
  proxyReq.on('error', function(e) {
    log('ERR', '请求失败: ' + e.message);
    if (!res.headersSent) {
      setCorsHeaders(res);
      sendJSON(res, 502, { error: 'proxy_error', message: e.message, target: parsed.hostname });
    }
  });
  
  proxyReq.on('timeout', function() {
    log('ERR', '请求超时: ' + parsed.hostname);
    proxyReq.destroy();
    if (!res.headersSent) {
      setCorsHeaders(res);
      sendJSON(res, 504, { error: 'timeout', target: parsed.hostname });
    }
  });
  
  proxyReq.end();
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function sendJSON(res, statusCode, data) {
  if (res.headersSent) return;
  var body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

// ========== 路由 ==========
var server = http.createServer(function(req, res) {
  setCorsHeaders(res);
  
  // CORS 预检
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  
  // 解析路径
  var urlStr = 'http://localhost' + req.url;
  var parsed;
  try { parsed = new URL(urlStr); } catch(e) {
    sendJSON(res, 400, { error: 'bad_request' });
    return;
  }
  var pathname = parsed.pathname;
  
  // ---- 状态检查 ----
  if (pathname === '/status') {
    sendJSON(res, 200, {
      status: 'ok',
      mode: 'android-proxy',
      version: '1.2',
      port: PORT,
      uptime: Math.round(process.uptime()),
      kpl_host: KPL_HOST,
      message: 'KPL安卓模拟代理已启动',
    });
    return;
  }
  
  // ---- 测试接口：直接请求KPL并返回结果 ----
  if (pathname === '/test') {
    var testUrl = 'https://' + KPL_HOST + KPL_BASE_PATH + '?Order=1&st=3&a=RealRankingInfo&apiv=w21&Type=1&c=ZhiShuRanking&PhoneOSNew=18&Version=5.13.0.0&IsZZ=0&Token=0&ZSType=7&';
    doProxy(testUrl, { 'Referer': 'https://' + KPL_HOST + '/' }, res);
    return;
  }
  
  // ---- KPL API 代理 ----
  if (pathname === '/kpl') {
    // 支持通过 host 参数指定目标域名
    var targetHost = parsed.searchParams.get('host') || KPL_HOST;
    var kplUrl = 'https://' + targetHost + KPL_BASE_PATH + parsed.search;
    // 移除 host 参数，避免传递给目标服务器
    kplUrl = kplUrl.replace(/[?&]host=[^&]*/g, '');
    if (kplUrl.endsWith('?')) kplUrl = kplUrl.slice(0, -1);
    doProxy(kplUrl, { 'Referer': 'https://' + targetHost + '/' }, res);
    return;
  }
  
  // ---- 通用 URL 代理 ----
  if (pathname === '/proxy') {
    var targetUrl = parsed.searchParams.get('url');
    if (!targetUrl) {
      sendJSON(res, 400, { error: 'missing_url', message: '请提供 url 参数' });
      return;
    }
    doProxy(targetUrl, null, res);
    return;
  }
  
  // ---- 404 ----
  sendJSON(res, 404, { error: 'not_found', message: '可用: /status, /test, /kpl, /proxy' });
});

// ========== 启动 ==========
server.listen(PORT, function() {
  console.log('');
  console.log('==================================================');
  console.log('  KPL 板块监控 · 安卓模拟代理服务器 v1.3');
  console.log('==================================================');
  console.log('  代理地址:  http://localhost:' + PORT);
  console.log('  KPL接口:  http://localhost:' + PORT + '/kpl?参数...');
  console.log('  测试接口: http://localhost:' + PORT + '/test');
  console.log('  状态检查: http://localhost:' + PORT + '/status');
  console.log('--------------------------------------------------');
  console.log('  KPL域名:  ' + KPL_HOST);
  console.log('  已注入安卓请求头，模拟开盘啦APP环境');
  console.log('  用浏览器打开 kpl1.7.html 即可使用');
  console.log('==================================================');
  console.log('');
});

// 全局异常捕获，防止代理崩溃
process.on('uncaughtException', function(err) {
  log('FATAL', '未捕获异常: ' + err.message);
  log('FATAL', err.stack || '');
});

server.on('error', function(err) {
  if (err.code === 'EADDRINUSE') {
    console.error('错误: 端口 ' + PORT + ' 已被占用！');
    console.error('  请改用其他端口: node server.js ' + (PORT + 1));
    process.exit(1);
  } else {
    console.error('服务器错误:', err.message);
  }
});
