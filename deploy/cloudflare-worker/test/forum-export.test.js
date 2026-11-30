import assert from "node:assert/strict";
import test from "node:test";
import { formatReportCopies, renderReport } from "../src/index.js";

const strip = text => text.replace(/\x1b\[[0-9;]*m/g, "");
const width = text => [...text].reduce((sum, char) => sum + (/^[\x00-\x7f·✓]$/.test(char) ? 1 : 2), 0);
function fixture(city = "咸宁", family = "v4") {
  const results = ["ct", "cu", "cm"].map((carrier, index) => ({
    carrier, label: "湖北" + ["电信", "联通", "移动"][index], status: "ok", latency_ms: 144,
    node_id: String(index + 1).repeat(32), node_used: true,
    node_info: { city, city_status: "verified", source: "third_party", name: `${city}${["电信", "联通", "移动"][index]}1号` },
    single: { upload_mbps: 167.40, download_mbps: 114.29,
      upload_retransmission: { sent_bytes: 10000, retransmitted_bytes: 311 } },
  }));
  return {
    id: "ForumExample", tested_at: 1792098158, source_ip_masked: "203.0.*.*", version: "1.6.1",
    target_mbps: 200, traffic_rx_bytes: 253540000, traffic_tx_bytes: 368410000,
    speed_data: JSON.stringify([{ version: 1, region: { code: "hb", name: "湖北" }, family,
      target_mbps: 200, results }]),
    nq_url: "https://nodequality.com/r/VerifiedReport", bind_status: "verified_stale",
    nq_identity_reason: "linked_sq", time_gap_seconds: (106 * 24 + 9) * 3600,
  };
}
const ansiBlocks = markdown => [...markdown.matchAll(/```ansi\n([\s\S]*?)\n```/g)].map(match => match[1]);

test("forum rows and long verification fit 80 columns without losing metrics, names or colors", () => {
  for (const family of ["v4", "v6"]) for (const city of ["咸宁", "乌鲁木齐"]) {
    const report = fixture(city, family);
    const copies = formatReportCopies(report, { reportUrl: "https://sq.example/r/ForumExample" });
    const ansi = ansiBlocks(copies.nodeseek)[0];
    const plain = strip(ansi);
    for (const line of plain.split("\n")) assert.ok(width(line) <= 80, `${width(line)}: ${line}`);
    assert.match(plain, new RegExp(`电信 +144ms +3\\.11% +167\\.40Mbps +114\\.29Mbps +${city}电信1号（IPv${family.slice(1)}） · 第三方`));
    assert.match(ansi, /\x1b\[38;2;255;165;0m +3\.11%\x1b\[0m/);
    const notice = plain.slice(plain.indexOf("关联校验："), plain.indexOf("\n\n湖北"));
    assert.equal(notice.split("\n").length, 3);
    assert.ok(notice.replace(/\s/g, "").includes("NodeQuality已与新测速校验身份，此历史SQ的出口身份与新测速匹配；两次检测相差106天9小时，超过60分钟。"));
    assert.match(copies.text, /114\.29Mbps {6}/);
    assert.match(copies.markdown, /114\.29Mbps {6}/);
    const page = renderReport(report, { tab: "sq" });
    assert.match(page, /114\.29Mbps<\/span> {6}/);
  }
});

test("oversized names get exact references instead of truncation or broken rows", () => {
  const city = "巴音郭楞蒙古自治州";
  const copies = formatReportCopies(fixture(city));
  const plain = strip(ansiBlocks(copies.nodeseek)[0]);
  for (const line of plain.split("\n")) assert.ok(width(line) <= 80, line);
  for (const [index, carrier] of ["电信", "联通", "移动"].entries()) {
    assert.match(plain, new RegExp(`${carrier} +144ms[^\\n]+\\[${index + 1}\\]`));
    assert.ok(plain.includes(`[${index + 1}] ${city}${carrier}1号（IPv4） · 第三方`));
  }
});

test("forum adaptation preserves NQ content and legacy SQ rows", () => {
  const report = fixture();
  report.speed_data = "";
  report.speed_text = "\x1b[32m湖北电信 167.40Mbps\x1b[0m";
  const content = "\x1b[36mNodeQuality 原始内容\x1b[0m\n  固定空白和布局";
  const copies = formatReportCopies(report, { snapshot: { pages: [
    { id: "basic", title: "基本信息", format: "ansi", content },
  ] } });
  assert.ok(copies.nodeseek.includes(content));
  assert.ok(copies.nodeseek.includes(report.speed_text));
  assert.deepEqual([...copies.nodeseek.matchAll(/^::: tab-item (.+)$/gm)].map(match => match[1]), ["基本信息", "速度质量"]);
});

test("redacted copies hide source addresses and original links across NQ pages and two SQ results", () => {
  const current = { ...fixture(), id: "CurrentSq001", source_ip_masked: "198.51.*.*",
    version: "1.7.2", nq_tested_at: 1792098000 };
  const previous = { ...fixture(), id: "EarlierSq001", tested_at: current.tested_at - 3600,
    source_ip_masked: "2001:db8:abcd::/48", speed_data: "", version: "1.7.2",
    speed_text: "\x1b[36mLocal IPv6: 2001:DB8:ABCD::42\x1b[0m\n" +
      "历史 SQ 52.34Mbps\n详情 https://sq.example/r/EarlierSq001?tab=sq",
    speed_url: "https://images.example/earlier.webp" };
  const ip = "\x1b[1mIP质量体检报告：\x1b[36m198.\x1b[32m51.100.42\x1b[0m\n" +
    "自治系统号：AS64500\n地区：香港\n地图：https://check.place/22.2578,114.1657,15,cn\n" +
    "报告链接：\x1b[4mhttps://Report.\x1b[32mCheck.Place/ip/secret\x1b[0m";
  const route = "\x1b[1m网络质量体检报告：\x1b[36m198.51.100.*\x1b[0m\n" +
    "注册信息：AS64500, 198.51.100.0/24\n地理路径：香港 -> 北京    自治系统路径：AS64500 -> AS4134\n" +
    "\x1b[1m 1\x1b[0m    \x1b[32m0.39ms\x1b[0m  192.0.2.*    本机网关\n" +
    "\x1b[1m 2-3\x1b[0m  \x1b[32m0.59ms\x1b[0m  10.1.*.*    RFC1918\n" +
    " 4    43.10ms  203.0.113.*  AS4134\n" +
    " 5    46.50ms  2001:0db8:ABCD:*:*:*:*:*    AS64500";
  const hardware = "硬件质量体检报告：192.0.2.55\n脚本版本：v2026-05-21\n" +
    "https://github.com/xykt/HardwareQuality\nhttps://browser.geekbench.com/v5/cpu/24859275";
  const options = {
    reportUrl: "https://sq.example/r/CurrentSq001", sqReports: [current, previous],
    snapshot: { pages: [
      { id: "all", title: "全部", format: "ansi", content: ["NQ 全部", hardware, ip, route,
        "https://nodequality.com/r/VerifiedReport?tab=ip-quality"].join("\n\n") },
      { id: "basic", title: "基本信息", format: "ansi", content: hardware },
      { id: "ip-quality", title: "IP质量", format: "ansi", content: ip },
      { id: "return-route", title: "回程路由", format: "ansi", content: route },
      { id: "network-quality", title: "网络质量", format: "image", image_url: "https://images.example/network.webp" },
    ] },
  };
  const normal = formatReportCopies(current, options);
  const redacted = formatReportCopies(current, { ...options, redacted: true });

  for (const [format, copy] of Object.entries(redacted)) {
    const visible = strip(copy);
    for (const secret of ["198.51.", "192.0.2.", "2001:db8:", "2001:0db8:",
      "CurrentSq001", "EarlierSq001", "VerifiedReport", "report.check.place", "/ip/secret", "images.example", "本机网关"]) {
      assert.ok(!visible.toLowerCase().includes(secret.toLowerCase()), `${format} includes ${secret}`);
    }
    for (const retained of ["脚本版本：1.7.2", "脚本版本：v2026-05-21", "167.40Mbps", "52.34Mbps", "关联校验", "实际流量", "香港", "AS64500, Prefix/24",
      "0.59ms  10.1.*.*", "43.10ms  203.0.113.*", "46.50ms", "https://sq.example/run",
      "https://github.com/xykt/HardwareQuality", "https://check.place/22.2578,114.1657,15,cn",
      "https://browser.geekbench.com/v5/cpu/24859275", "脱敏导出已省略原报告图片。"]) {
      assert.ok(visible.includes(retained), `${format} misses ${retained}`);
    }
    assert.equal((visible.match(/SpeedQuality 测速报告：/g) || []).length, 2);
  }
  assert.match(redacted.text, /^NQ 全部/);
  assert.match(redacted.nodeseek, /\x1b\[32m0\.59ms\x1b\[0m/);
  assert.deepEqual([...redacted.nodeseek.matchAll(/^::: tab-item (.+)$/gm)].map(match => match[1].split(" ")[0]),
    ["基本信息", "IP质量", "回程路由", "网络质量", "速度质量", "速度质量"]);
  assert.ok(normal.nodeseek.includes(ip));
  assert.ok(normal.text.includes("https://nodequality.com/r/VerifiedReport?tab=ip-quality"));
  assert.ok(normal.markdown.includes("https://images.example/earlier.webp"));
  assert.ok(normal.markdown.includes(options.reportUrl));
});

test("redacted legacy text removes IPv6 forms without changing version and timestamp fields", () => {
  const report = { ...fixture(), nq_url: "", bind_status: "standalone", source_ip_masked: "2001:db8::/48", speed_data: "",
    version: "198.51.100.1", speed_text: "本机 IP：198.51.100.2\n" +
      "出口 IPv6：[2001:DB8:0:0::100%ens3]:443\n" +
      "源 IP：2001:db8:*:*:*:*:*\n" +
      "目标 2001:db8:1::1  123.40Mbps  11:54:46\n" +
      "关联 /r/ForumExample?tab=sq" };
  for (const copy of Object.values(formatReportCopies(report, { reportPath: "/r/ForumExample", redacted: true }))) {
    const visible = strip(copy);
    assert.doesNotMatch(visible, /198\.51\.100\.2|2001:db8:|ens3|ForumExample/i);
    assert.match(visible, /脚本版本：198\.51\.100\.1/);
    // The IPQuality variant can shorten zero hextets, so its source prefix is ambiguous.
    assert.match(visible, /123\.40Mbps  11:54:46/);
  }
});

test("redacted copies cover a legacy NQ JSON page with another source address family", () => {
  const report = fixture();
  const snapshot = { pages: [{ id: "ip-quality", title: "IP质量", format: "ansi",
    content: '{"IP":"2001:db8:abcd::a","Organization":"Example Network","ASN":64500}',
  }] };
  for (const copy of Object.values(formatReportCopies(report, { snapshot, redacted: true }))) {
    assert.doesNotMatch(copy, /2001:db8|203\.0\.\*\.\*/);
    assert.match(copy, /"Organization":"Example Network","ASN":64500/);
  }
});
