"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { isHighConfidenceSecret } = require("../src/secrets");
const { isCode, routeContent } = require("../src/routing");
const { FrequencyStore, hashesFor, v2HashesFor, legacyKiloHash } = require("../src/frequency");
const core = require("../src/core-node");

test("ordinary capitalized words are retained without weakening explicit protection", () => {
  for (const text of ["Collegiate", "Collegiate ", " Collegiate", "University", "Internationalization", "collegiate", "COLLEGIATE"]) {
    const result = core.route({ text });
    assert.equal(result.action, "default", text);
    assert.equal(result.frequencyEligible, true);
    assert.equal(result.redactedText, undefined);
  }
  for (const text of ["Collegiate123", "rAnDoMlEtTeRs", "ghp_" + "a".repeat(36)]) {
    assert.equal(core.route({ text }).action, "ignored", text);
  }
  assert.equal(core.route({ text: "Collegiate", formats: ["Clipboard Viewer Ignore"] }).action, "ignored");
  assert.equal(core.route({ text: 'Note: password="Collegiate"' }).redactedText, 'Note: password="[REDACTED]"');
});

test("bare UUID-shaped values are excluded but unlabeled document and URL identifiers survive", () => {
  const uuid = "550e8400-e29b-41d4-a716-446655440000";
  for (const text of [uuid, " " + uuid + " ", uuid.toUpperCase(), "00000000-0000-0000-0000-000000000000"]) {
    assert.equal(core.route({ text }).action, "ignored", text);
    assert.equal(core.route({ text }).frequencyEligible, false);
  }
  for (const text of ["Record " + uuid, JSON.stringify({ id: uuid, ok: true }), "https://example.test/" + uuid, "https://example.test/?id=" + uuid]) {
    const result = core.route({ text });
    assert.notEqual(result.action, "ignored", text);
    assert.equal(result.redactedText, undefined);
    assert.equal(result.frequencyEligible, true);
  }
  assert.equal(core.route({ text: JSON.stringify({ api_key: uuid, ok: true }) }).redactedText, '{"api_key":"[REDACTED]","ok":true}');
  assert.equal(core.route({ text: "https://example.test/?api_key=" + uuid }).redactedText, "https://example.test/?api_key=[REDACTED]");
});

test("compact JSON containers are not mistaken for standalone passwords", () => {
  const documents = [
    { level: "INFO", count: 1 },
    [{ result: "SYNC_COMPLETE", revision: "r20260921" }],
    { component: "example_worker", code: "SYNC_COMPLETE", entries: Array.from({ length: 30 }, (_, i) => ({ id: "record-" + i, status: "DONE" })) },
    { id: "a1b2".repeat(16) },
  ];
  for (const value of documents) {
    for (const text of [JSON.stringify(value), JSON.stringify(value, null, 2)]) {
      assert.equal(isHighConfidenceSecret(text), false);
      const result = core.route({ text });
      assert.notEqual(result.action, "ignored");
      assert.equal(result.redactedText, undefined);
      assert.equal(result.frequencyEligible, true);
    }
  }
});

test("generic standalone password guessing includes 150 characters but stops at 151", () => {
  for (const [length, ignored] of [[9, false], [10, true], [128, true], [150, true], [151, false], [3000, false]]) {
    const text = "Z9" + "q".repeat(length - 2);
    assert.equal(core.route({ text }).action === "ignored", ignored, "length " + length);
  }
  assert.equal(core.route({ text: "a1b2".repeat(16) }).action, "ignored", "bare ambiguous hex remains protected");
});

test("JSON exemption does not bypass embedded secrets or password-manager metadata", () => {
  const key = "ghp_" + "a".repeat(36);
  for (const [text, expected] of [
    [JSON.stringify({ password: "ExamplePass123!", ok: true }), '{"password":"[REDACTED]","ok":true}'],
    [JSON.stringify([key, "SYNC_COMPLETE"]), '["[REDACTED]","SYNC_COMPLETE"]'],
  ]) {
    const result = core.route({ text });
    assert.equal(result.action, "artifacts");
    assert.equal(result.redactedText, expected);
    assert.equal(result.frequencyEligible, false);
  }
  assert.equal(core.route({ text: '{"level":"INFO","count":1}', formats: ["Clipboard Viewer Ignore"] }).action, "ignored");
});

test("explicit long credentials are protected independently of the generic length cap", () => {
  const key = "sk-" + "q".repeat(180);
  assert.equal(core.route({ text: key }).action, "ignored");
  assert.equal(core.route({ text: "Request uses " + key }).redactedText, "Request uses [REDACTED]");
  assert.equal(core.route({ text: "API_KEY=" + "q".repeat(180) }).action, "ignored");
});

test("redacts recognizable embedded secrets without guessing at ordinary prose and URL identifiers", () => {
  const token = "ghp_" + "a".repeat(36);
  const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature";
  const pairs = [
    [`Please use ${token} for this request.`, "Please use [REDACTED] for this request."],
    ['{"password":"two words", "result":"ok"}', '{"password":"[REDACTED]", "result":"ok"}'],
    ['{"password":"$ecret123!", "result":"ok"}', '{"password":"[REDACTED]", "result":"ok"}'],
    ['Configuration:\nAZURE_API_KEY="' + "a".repeat(32) + '"\nregion=west', 'Configuration:\nAZURE_API_KEY="[REDACTED]"\nregion=west'],
    ['Configuration:\nAPI_KEY=' + "a".repeat(32) + '\nregion=west', 'Configuration:\nAPI_KEY=[REDACTED]\nregion=west'],
    [`Request:\nAuthorization: Bearer ${token}\nAccept: text/plain`, "Request:\nAuthorization: Bearer [REDACTED]\nAccept: text/plain"],
    [`The JWT is ${jwt}. Keep it private.`, "The JWT is [REDACTED]. Keep it private."],
    ["Key follows:\n-----BEGIN PRIVATE KEY-----\nYWJj\n-----END PRIVATE KEY-----\nDone", "Key follows:\n[REDACTED]\nDone"],
    ["https://example.test/?access_token=abc123&q=hello", "https://example.test/?access_token=[REDACTED]&q=hello"],
    ["See https://user:password@example.test/path", "See https://user:[REDACTED]@example.test/path"],
    ["https://calendar.google.com/calendar/ical/example/private-" + "a".repeat(32) + "/basic.ics", "https://calendar.google.com/calendar/ical/example/private-[REDACTED]/basic.ics"],
  ];
  for (const [input, expected] of pairs) {
    assert.equal(core.redactSecrets(input).text, expected);
    assert.equal(core.redactSecrets(expected).text, expected, "redaction must be idempotent");
    assert.equal(core.route({ text: input }).frequencyEligible, false);
  }
  for (const input of ["MixedCaseWords123 are ordinary prose", "Commit " + "a".repeat(40), "UUID 550e8400-e29b-41d4-a716-446655440000", "https://example.test/path/" + token + "?id=AbCd0123456789", "https://youtu.be/AbCd0123456", "https://example.test/?q=token=ordinary", "Use API_KEY=$env:API_KEY", "Use token=${ACCESS_TOKEN}"]) {
    assert.equal(core.redactSecrets(input).text, input);
    assert.equal(core.redactSecrets(input).redacted, false);
  }
});

test("mixed text is stored redacted, while standalone secrets and conceal metadata remain excluded", () => {
  const token = "ghp_" + "a".repeat(36);
  assert.equal(core.route({ text: token }).action, "ignored");
  assert.equal(core.route({ text: "API_KEY=" + "a".repeat(32) }).action, "ignored");
  assert.equal(core.route({ text: "Please use " + token, formats: ["Clipboard Viewer Ignore"] }).action, "ignored");
  const result = core.route({ text: '{"token":"' + token + '","ok":true}' });
  assert.equal(result.action, "artifacts");
  assert.equal(result.redactedText, '{"token":"[REDACTED]","ok":true}');
  assert.equal(result.frequencyEligible, false);
  assert.equal(core.route({ text: "Note " + token, formats: ["image/png"] }).redactedText, "Note [REDACTED]");
});
test("source code is stored exactly as copied when no literal secret follows a credential name", () => {
  const unchanged = [
    "const token = getToken();", "password: string;", "if (token === null) return;", "token := getToken()",
    'if (token == "abc")', "token: str = None", "def login(user, password: str) -> bool:",
    "const password = process.env.DB_PASSWORD;",
    // Single lines that used to be dropped from history altogether.
    "token = getTokenFromStore()", "password = getpass.getpass()", "token=getTokenFromStore()", "max_tokens=4096",
    'document.getElementById("main")',
    // Calls, awaits, constructors, lookups and property access.
    "const token = await fetchToken(userId, scope);", "token = new AuthToken(user)", 'api_key = os.environ["API_KEY"]',
    "$token = $request->input('token');", "self.password = password", "this.token = token;",
    "const secret = config.auth.secret;", "token = response.data.token", "connect(user=user, password=password)",
    "connect(\n    user=user,\n    password=password,\n    api_key=api_key\n)",
    // A colon or equals sign that does not introduce a value.
    'if not password:\n    raise ValueError("missing")', "case token:\n  return next();", "tokens.map(token => token.id);",
    "let t = Token::new();", 'if [[ $token =~ ^abc ]]; then', "if (typeof token === 'string') use(token);",
    // Types and signatures.
    "interface Login {\n  user: string;\n  password: string | null;\n  token?: Token;\n}",
    "fn login(user: &str, password: &str) -> Result<Token> {", "password: Optional[str] = None",
    "async function login(password: string, token: AuthToken) {}",
    // The credential name is text inside a string, and the next quote closes that string.
    'password = input("Password: ")', 'console.log("token: " + token);\nshow("done");',
    "secret = getpass('Secret: ')\nname = 'demo'", 'print(f"token: {token}")', 'throw new Error("Invalid token: expired");',
    // Ambiguous plain names are kept inside something that is plainly code.
    "def ask():\n    password = value\n    return password", "const options = {\n  user: name,\n  password: pw,\n  token\n};\nconnect(options);",
    // References and placeholders, not values.
    "TOKEN=$GITHUB_TOKEN", "token=$1", "password: ${{ secrets.DB_PASSWORD }}", "TOKEN=$(cat token.txt)",
    'curl -H "Authorization: Bearer $TOKEN" https://example.test/', "const h = `Authorization: Bearer ${token}`;",
    "fetch(`https://example.test/?token=${token}`);", "password: !secret wifi_password", "<label>Password:</label>",
    "secret:\n  name: demo", '{"token":null,"secret":true}',
    'ok = (\n  token == "("\n)', 'token_types = ["access_token", "refresh_token"]', 'const url = "/login?token=%s";',
    "export RESTIC_PASSWORD_FILE=$HOME/.config/backup/key", "print(f'token={len(tokens)}')", "npm_config_allow_same_version=true",
    "const TOKEN = /\\bfoo\\(|\\.bar\\(/;", 'print(f"password={password!r}")', 'secret_patterns = ["^{name}::", "two words"]',
    "def check(user, password=_UNSET):", "secret=${secret//[[:space:]]/}", "echo API_KEY=[hidden]", "class Usage:\n    token_count: int = 0", "# an odd ` mark\ndef check(user, password=_UNSET):\n    return user",
  ];
  for (const text of unchanged) {
    const result = core.route({ text });
    assert.equal(result.redactedText, undefined, text);
    assert.notEqual(result.action, "ignored", text);
    assert.equal(result.frequencyEligible, true, text);
  }
});

test("literal secrets are still hidden in settings, logs and code", () => {
  const code = "import os\n\ndef connect():\n    ";
  for (const [text, expected] of [
    ["host: db\npassword: Tr0ub4dor&3\nport: 5432", "host: db\npassword: [REDACTED]\nport: 5432"],
    ["HOST=db\nDB_PASSWORD=hunter2hunter2\nPORT=1", "HOST=db\nDB_PASSWORD=[REDACTED]\nPORT=1"],
    ["user: bob\npassword: letmein", "user: bob\npassword: [REDACTED]"],
    ["[client]\nuser = bob\npassword = letmein", "[client]\nuser = bob\npassword = [REDACTED]"],
    ["2026-01-02 10:00:00 INFO login user=bob token=abcdef done", "2026-01-02 10:00:00 INFO login user=bob token=[REDACTED] done"],
    ["Data Source=db;User=sa;Password=letmein;", "Data Source=db;User=sa;Password=[REDACTED];"],
    ["password: MyDog(rex", "password: [REDACTED]"],
    ["password: Tr0ub4dor(3)", "password: [REDACTED]"],
    ["password: \u05e1\u05d9\u05e1\u05de\u05d4", "password: [REDACTED]"],
    ["Password:\nhunter2", "Password:\n[REDACTED]"],
    ["# settings\nPASSWORD==abc123", "# settings\nPASSWORD=[REDACTED]"],
    // A shell script is code, but its unquoted values are literal text.
    ['#!/bin/sh\nexport DB_PASSWORD=letmein\nif [ -z "$1" ]; then run_job; fi\nstop_job;', '#!/bin/sh\nexport DB_PASSWORD=[REDACTED]\nif [ -z "$1" ]; then run_job; fi\nstop_job;'],
    // Quoted values, in every way that languages introduce them.
    ['const apiKey = "abc123def456ghi789";', 'const apiKey = "[REDACTED]";'],
    [code + 'password = "letmein"', code + 'password = "[REDACTED]"'],
    [code + 'password: str = "letmein"', code + 'password: str = "[REDACTED]"'],
    [code + 'password = b"letmein"', code + 'password = b"[REDACTED]"'],
    ['password := "letmein"', 'password := "[REDACTED]"'],
    ["'password' => 'letmein',", "'password' => '[REDACTED]',"],
    ["const token = `letmein`;", "const token = `[REDACTED]`;"],
    ['login(token=wrap(password="letmein"))', 'login(token=wrap(password="[REDACTED]"))'],
    ["Here's the users' password: 'letmein'", "Here's the users' password: '[REDACTED]'"],
    // Random-looking text is not mistaken for a name or a harmless argument.
    [code + "token = a1b2c3d4e5f6", code + "token = [REDACTED]"],
    [code + 'password = b64decode("aHVudGVyMmh1bnRlcjI=")', code + 'password = b64decode("[REDACTED]")'],
    ['echo "TOKEN=letmein" > .env', 'echo "TOKEN=[REDACTED]" > .env'],
    ['const options = { password: ["letmein"] };', 'const options = { password: ["[REDACTED]"] };'],
    ["start();\n// password: hunter22\nstop();", "start();\n// password: [REDACTED]\nstop();"],
    ["start();\nrun();\nstop();\n\npassword: QxTrbZkWnLpVdm\n", "start();\nrun();\nstop();\n\npassword: [REDACTED]\n"],
    ["Use npm_" + "a1B2".repeat(9), "Use [REDACTED]"],
    ['connect("Server=db;Password=letmein;");', 'connect("Server=db;Password=[REDACTED];");'],
  ]) {
    const result = core.route({ text });
    assert.equal(result.redactedText, expected, text);
    assert.equal(core.redactSecrets(expected).text, expected, "redaction must be idempotent: " + expected);
  }
  for (const text of ["DB_PASSWORD=hunter2hunter2", "token = abcdef123456", "pass=12345678", "rAnDoMlEtTeRs", "aB3xK9(q7Lm2Z)", 'setKey("aB3xK9q7Lm2Z")']) {
    assert.equal(core.route({ text }).action, "ignored", text);
  }
});

test("secret checks stay fast on one very long line", () => {
  const text = JSON.stringify(Array.from({ length: 20000 }, (_, i) => ({ id: "record-" + i, token: null, note: "it's fine" })));
  const started = process.hrtime.bigint();
  assert.equal(core.redactSecrets(text).text, text);
  assert.ok(Number(process.hrtime.bigint() - started) / 1e6 < 3000);
});

const { buildCandidate, stableStringify } = require("../src/commands");

const root = path.resolve(__dirname, "..");
const publicManifest = JSON.parse(fs.readFileSync(path.join(root, "manifest", "public-commands.json"), "utf8"));
const canonical = publicManifest.commands.filter((entry) => entry.group === "canonical");
const moonlander = publicManifest.commands.filter((entry) => entry.group === "moonlander");
const manifest = {
  managedIdentities: canonical.map((entry) => entry.identity),
  managed: canonical.map((entry) => ({ identity: entry.identity, aliases: {} })),
  protectedIdentities: moonlander.map((entry) => entry.identity),
  protectedNames: moonlander.map((entry) => entry.name),
};

test("restores conservative opaque-secret protection with structured exemptions", () => {
  assert.equal(isHighConfidenceSecret("-----BEGIN PRIVATE KEY-----\nplaceholder\n-----END PRIVATE KEY-----"), true);
  assert.equal(isHighConfidenceSecret("sk-abcdefghijklmnopqrstuvwxyz0123456789"), true);
  assert.equal(isHighConfidenceSecret("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature"), true);
  assert.equal(isHighConfidenceSecret("AKIAABCDEFGHIJKLMNOP"), true);
  assert.equal(isHighConfidenceSecret("-----BEGIN CERTIFICATE-----\npublic material\n-----END CERTIFICATE-----"), false);
  assert.equal(isHighConfidenceSecret("0123456789abcdef0123456789abcdef"), true);
  assert.equal(isHighConfidenceSecret("a".repeat(64)), true);
  assert.equal(isHighConfidenceSecret("OpaqueSecret123456"), true);
  assert.equal(isHighConfidenceSecret("550e8400-e29b-41d4-a716-446655440000"), true);
  assert.equal(isHighConfidenceSecret("https://example.test/path?query=mixed-ABC123"), false);
  assert.equal(isHighConfidenceSecret("D:\\work\\file-2026.txt"), false);
  assert.equal(isHighConfidenceSecret("/srv/copyq/release-16.0.0"), false);
  assert.equal(isHighConfidenceSecret("v16.0.0-beta.1"), false);
  assert.equal(isHighConfidenceSecret("COPYQ-1234"), false);
});

test("saves a commit ID or an ordinary file name copied alone, and nothing that only resembles one", () => {
  const commit = "0123456789abcdef0123456789abcdef01234567";
  for (const text of [commit, commit.toUpperCase(), `  ${commit}\n`, "WhatsAppImage123.jpeg", "Invoice_2026-12.PDF", "IMG_20261225_101500.jpg",
    "CopyQ-Setup-3f2a9c.zip", "backup2026.tar.gz", "Song01.mp3", "setup-ui.Tests.ps1", "Dockerfile2.yaml", "\u05d7\u05e9\u05d1\u05d5\u05e0\u05d9\u05ea2026A.pdf"]) {
    assert.equal(isHighConfidenceSecret(text), false, text);
    assert.notEqual(routeContent({ text }).action, "ignored", text);
  }
  for (const text of [commit.slice(1), commit + "0", commit.slice(0, 39) + "G", commit.slice(0, 20) + commit.slice(20).toUpperCase(),
    "Opaque.Password123", "Opaque123.pdfx", "Pass123!@.pdf", "Pass?123.pdf", "0123456789abcdef0123456789abcdef", "a".repeat(64),
    "550e8400-e29b-41d4-a716-446655440000", "ghp_abcdefghijklmnopqrstuvwxyz1234567890"]) {
    assert.equal(isHighConfidenceSecret(text), true, text);
  }
  assert.equal(isHighConfidenceSecret(commit, ["Clipboard Viewer Ignore"]), true);
  assert.equal(isHighConfidenceSecret("Invoice_2026-12.pdf", ["Clipboard Viewer Ignore"]), true);
  assert.equal(routeContent({ text: "ghp_abcdefghijklmnopqrstuvwxyz1234567890.txt" }).redactedText, "[REDACTED].txt");
  assert.equal(routeContent({ text: `API_KEY=${commit}` }).action, "ignored");
});

test("routes BIG only at the exact 5000-character threshold", () => {
  assert.equal(routeContent({ text: "a".repeat(4999) }).action, "default");
  assert.equal(routeContent({ text: "a".repeat(5000) }).action, "big");
});

test("secret checks precede image and CopyQ metadata passthrough", () => {
  for (const formats of [["image/png"], ["application/x-copyq-owner"], ["image/png", "Clipboard Viewer Ignore"]]) {
    assert.equal(routeContent({ text: "ghp_abcdefghijklmnopqrstuvwxyz1234567890", formats, mimeOwner: "application/x-copyq-owner" }).action, "ignored");
  }
  assert.equal(routeContent({ text: "", formats: ["image/png", "Clipboard Viewer Ignore"] }).action, "ignored");
});

test("image copies retain opaque labels without treating them as standalone passwords", () => {
  const windowsFormats = ["PNG", "Format17", "HTML Format", "UniformResourceLocatorW", "Chromium internal source RFH token", "Chromium internal source URL", "Bitmap", "DeviceIndependentBitmap"];
  const imageFormats = [windowsFormats, ["image/png"], ["application/x-qt-image"], ['application/x-qt-windows-mime;value="PNG"'], ['application/x-qt-windows-mime;value="DeviceIndependentBitmap"']];
  for (const text of ["123e4567-e89b-42d3-a456-426614174000", "a1b2".repeat(16), "WhatsAppImage123"]) {
    assert.equal(core.route({ text }).action, "ignored", "text-only values still use password guessing");
    for (const formats of imageFormats) {
      assert.deepEqual(core.route({ text, formats }), { action: "passthrough", frequencyEligible: false });
      assert.equal(core.canSaveProtectedOnce({ text, formats }), false, "images must not offer a text-only save");
    }
  }
});

test("image metadata does not override explicit credentials or password-manager concealment", () => {
  for (const formats of [["image/png"], ["PNG", "Bitmap"], ['application/x-qt-windows-mime;value="PNG"']]) {
    assert.equal(core.route({ text: "ghp_" + "a".repeat(36), formats }).action, "ignored");
    assert.equal(core.route({ text: "opaque image label", formats: [...formats, "Clipboard Viewer Ignore"] }).action, "ignored");
    assert.equal(core.route({ text: 'Note: api_key="synthetic credential"', formats }).redactedText, 'Note: api_key="[REDACTED]"');
  }
});

test("HTML URL and Chromium source formats alone do not bypass text secret checks", () => {
  for (const format of ["HTML Format", "UniformResourceLocatorW", "Chromium internal source RFH token", "Chromium internal source URL", 'application/x-qt-windows-mime;value="HTML Format"']) {
    assert.equal(core.route({ text: "123e4567-e89b-42d3-a456-426614174000", formats: [format] }).action, "ignored");
  }
});

test("invisible formatting does not disguise a standalone key", () => {
  assert.equal(isHighConfidenceSecret("\u200bghp_abcdefghijklmnopqrstuvwxyz1234567890\u200b"), true);
  assert.equal(isHighConfidenceSecret("\u2066OpaqueSecret123456\u2069"), true);
});

test("private calendar capability URLs are secrets but public calendar and normal URLs are allowed", () => {
  assert.equal(isHighConfidenceSecret("https://calendar.google.com/calendar/ical/example%40group.calendar.google.com/private-" + "a".repeat(32) + "/basic.ics"), true);
  for (const url of ["https://calendar.google.com/calendar/ical/example/public/basic.ics", "https://calendar.google.com/calendar/embed?src=example", "https://example.test/?q=Mixed123", "https://192.168.1.2:8443", "file:///D:/images/a%20photo.jpeg"]) {
    assert.equal(isHighConfidenceSecret(url), false, url);
  }
});

test("URL routing covers standalone HTTP FTP and file links without requiring a fetch", () => {
  for (const text of ["https://example.test/feed.ics", "https://localhost:8200", "https://192.168.1.2:8443", "ftp://example.test/file", "ftps://example.test/file", "file:///D:/images/a photo.jpeg"]) {
    assert.equal(routeContent({ text }).action, "url", text);
    assert.equal(routeContent({ text }).frequencyEligible, true);
  }
  assert.equal(routeContent({ text: "https://example.test/\nA message for a friend" }).action, "default");
});

test("routes bare nameservers separately or as one copied list", () => {
  for (const text of [
    "amalia.ns.cloudflare.com",
    "koa.ns.cloudflare.com",
    "amalia.ns.cloudflare.com\r\nkoa.ns.cloudflare.com",
    "  example.org.  ",
  ]) {
    assert.deepEqual(routeContent({ text }), { action: "url", frequencyEligible: true }, text);
  }
  for (const text of ["index.js", "notes.txt", "1.2.3", "https://example.com/\nNotes", "amalia.ns.cloudflare.com\nUse this nameserver"]) {
    assert.equal(routeContent({ text }).action, "default", text);
  }
  assert.equal(routeContent({ text: "amalia.ns.cloudflare.com", formats: ["application/x-copyq-secret"] }).action, "ignored");
  assert.equal(routeContent({ text: "Opaque.Password123" }).action, "ignored");
});

test("routes code without classifying prose as code", () => {
  for (const text of [
    "function demo() { return 1; }", "const answer = items.map(function (item) { return item.id; });",
    "token = getTokenFromStore()", "password: string;", "#!/bin/bash\necho hello", "import os", "from os import path",
    "if (count > 3) return early", "x = 1\ny = scale(2)\nz = join(x, y)\nprint(z)", ".card {\n  color: red;\n  margin: 0;\n}",
    "for name in names:\n    print(name)", 'if [ -n "$name" ]; then\n  echo "$name"\nfi', "$total = 1;\n$count = 2;",
    "SELECT name FROM users WHERE id = 4", "This runs at start.\n\nconst user = name;\nstart(user);",
  ]) assert.equal(routeContent({ text }).action, "code", text);
  for (const text of [
    "The team will return the report after the meeting.", "let me know when you arrive", "Let me know.", "let me know",
    "using the old method works", "class starts at 9 tomorrow", "package arrived", "import taxes are due on Monday",
    "export the file, then send it", "function keys are broken again", "wait for (at least) two days",
    "if (and only if) you agree, sign it", "return the book to the library.", "@sam can you look at this?", "@sam",
    "- what it does, when it runs, and what you still do each time;\n- what you tried;", "\u05E9\u05DC\u05D5\u05DD, \u05D0\u05E4\u05E9\u05E8 \u05DC\u05D3\u05D1\u05E8 \u05DE\u05D7\u05E8?",
  ]) assert.equal(routeContent({ text }).action, "default", text);
});

test("lists of links go to URLs, and prices are not shell prompts", () => {
  for (const text of ["https://a.example/1\nhttps://b.example/2\nhttps://c.example/3", "https://a.example/1\r\n\r\nexample.org"]) {
    assert.deepEqual(routeContent({ text }), { action: "url", frequencyEligible: true }, text);
  }
  assert.deepEqual(routeContent({ text: "https://a.example/?token=abcdef123\nhttps://b.example/2" }), {
    action: "url", frequencyEligible: false, redactedText: "https://a.example/?token=[REDACTED]\nhttps://b.example/2",
  });
  for (const text of ["$5.00 for lunch\n$3 tip", "$ 5 for lunch\n$ 3 tip", "See https://a.example/1\nand https://b.example/2"]) {
    assert.equal(routeContent({ text }).action, "default", text);
  }
});

test("classifies strong technical artifacts without diverting short technical text", () => {
  const receipt = JSON.stringify({ repository: "D:\\work\\repo", result: "published", branch: "main" });
  const powershell = "& 'D:\\tools\\publish.ps1' `\n  -Repo 'D:\\work\\repo' `\n  -Branch 'main'";
  const recoveryLog = "[21:17:14] RecoveryCapture started\nRELEASE_STAGE_FAILED: stage=RecoveryCapture\n--- backtrace ---\nentry@eval code:19";
  const transcript = "PS D:\\work> git status\nOn branch main\nnothing to commit";
  const logs = "2026-07-29T10:00:00Z INFO starting\n2026-07-29T10:00:01Z ERROR stopped";
  const stack = "Traceback (most recent call last):\n  File \"tool.py\", line 4, in <module>\nValueError: invalid";
  const diff = "diff --git a/a.js b/a.js\n@@ -1,1 +1,1 @@\n-old\n+new";
  const config = "host=localhost\nport=8080\nmode: safe";
  assert.equal(typeof core.isArtifact, "function");
  assert.equal(core.isArtifact(receipt), true);
  assert.equal(core.isArtifact(powershell), true);
  assert.equal(core.isArtifact(recoveryLog), true);
  assert.equal(core.isArtifact('["one","two"]'), true);
  assert.equal(core.isArtifact(transcript), true);
  assert.equal(core.isArtifact(logs), true);
  assert.equal(core.isArtifact(stack), true);
  assert.equal(core.isArtifact(diff), true);
  assert.equal(core.isArtifact(config), true);
  assert.equal(core.isArtifact('["one"]'), false);
  assert.equal(core.isArtifact("git status"), false);
  assert.equal(core.isArtifact("D:\\work\\repo"), false);
  assert.equal(core.isArtifact("Get-Process copyq"), false);
  assert.equal(core.isArtifact("A normal paragraph\nthat continues on another line."), false);
});

test("routing keeps primary placement separate from frequency eligibility", () => {
  assert.deepEqual(
    { ...routeContent({ text: "function demo() {}", formats: ["image/png"] }) },
    { action: "passthrough", frequencyEligible: false },
  );
  assert.deepEqual(
    { ...routeContent({ text: "https://example.test/thing" }) },
    { action: "url", frequencyEligible: true },
  );
  assert.deepEqual(
    { ...routeContent({ text: "a".repeat(5000) }) },
    { action: "big", frequencyEligible: true },
  );
  assert.deepEqual(
    { ...routeContent({ text: JSON.stringify({ repository: "repo", result: "published" }) }) },
    { action: "artifacts", frequencyEligible: true },
  );
  assert.deepEqual(
    { ...routeContent({ text: "const answer = 42;" }) },
    { action: "code", frequencyEligible: true },
  );
  assert.deepEqual(
    { ...routeContent({ text: "ordinary clipboard text" }) },
    { action: "default", frequencyEligible: true },
  );
  assert.deepEqual(
    { ...routeContent({ text: "ghp_abcdefghijklmnopqrstuvwxyz1234567890" }) },
    { action: "ignored", frequencyEligible: false },
  );
});

test("Markdown headings and quotations are not shell transcript prompts", () => {
  const markdown = "# CopyQ rendering test\n\nThis sentence contains **bold text** and *italic text*.\n\n- First test item\n- Second test item\n\n[Harmless example link](https://example.com)";
  for (const text of [markdown, "> A quoted sentence\n> Another quoted sentence", "# A heading\n\nNormal prose."]) {
    assert.equal(core.isArtifact(text), false, text);
    assert.equal(core.route({text}).action, "default", text);
  }
  for (const text of ["$ git status\nOn branch main", "root@host:~# git status\nOn branch main", "PS C:\\work> git status\nOn branch main"]) {
    assert.equal(core.isArtifact(text), true, text);
  }
});

test("frequency identity trims surrounding whitespace and promotes the sixth normalized copy", () => {
  let store = new FrequencyStore();
  const variants = ["dfosaij", "dfosaij ", " dfosaij", " dfosaij ", "dfosaij"];
  for (const text of variants) {
    const result = store.record(text);
    assert.notEqual(result.store, store);
    assert.equal(result.promote, false);
    assert.equal(result.canonicalText, "dfosaij");
    store = result.store;
  }
  const result = store.record("  dfosaij  ");
  assert.equal(result.promote, true);
  assert.equal(result.count, 6);
  assert.equal(result.key, hashesFor("dfosaij").key);
  assert.equal(Object.keys(result.store.snapshot().counters).length, 1);
});

test("v3 lazily imports normalized v2 and legacy counts without modifying either source", () => {
  const normalized = "old fixture text";
  const v2Key = v2HashesFor(normalized).key;
  const legacyKey = legacyKiloHash(normalized);
  const store = new FrequencyStore({
    v2: { version: 2, counters: { [v2Key]: { version: 2, first: "a", second: "b", count: 2, lastUsed: 1 } }, clock: 1 },
    frequent_usage_counts: { [legacyKey]: 3 },
  });
  const result = store.record("old fixture text");
  const snapshot = result.store.snapshot();
  assert.equal(result.count, 6);
  assert.equal(result.promote, true);
  assert.equal(JSON.stringify(snapshot).includes("old fixture text"), false);
  assert.equal(Object.keys(snapshot.counters).length, 1);
  assert.equal(store.v2.counters[v2Key].count, 2);
  assert.equal(store.legacy[legacyKey], 3);
});

test("dismissal resets only the active v3 count and undo adds post-dismissal copies", () => {
  let store = new FrequencyStore();
  for (let i = 0; i < 7; i += 1) store = store.record("repeat me").store;
  const key = hashesFor("repeat me").key;
  const dismissed = store.dismiss(key);
  assert.equal(dismissed.savedCount, 7);
  assert.equal(dismissed.store.snapshot().counters[key].count, 0);
  let afterDelete = dismissed.store.record(" repeat me ");
  assert.equal(afterDelete.count, 1);
  const restored = afterDelete.store.restore(key, dismissed.savedCount);
  assert.equal(restored.count, 8);
  assert.equal(restored.store.snapshot().counters[key].count, 8);
});

test("dismissal leaves a zero-count v3 tombstone even when the active counter is missing", () => {
  const key = hashesFor("legacy frequent item").key;
  const dismissed = new FrequencyStore().dismiss(key);
  assert.equal(dismissed.savedCount, 0);
  assert.equal(dismissed.store.snapshot().counters[key].count, 0);
  const next = dismissed.store.record("legacy frequent item");
  assert.equal(next.count, 1);
});

test("a dismissed Frequent item requires six fresh copies unless its deletion is undone", () => {
  let store = new FrequencyStore();
  for (let i = 0; i < 8; i += 1) store = store.record("dismiss me").store;
  const key = hashesFor("dismiss me").key;
  const dismissed = store.dismiss(key);
  store = dismissed.store;
  for (let i = 1; i <= 5; i += 1) {
    const copy = store.record(i % 2 ? " dismiss me" : "dismiss me ");
    assert.equal(copy.count, i);
    assert.equal(copy.promote, false);
    store = copy.store;
  }
  const sixth = store.record("dismiss me");
  assert.equal(sixth.count, 6);
  assert.equal(sixth.promote, true);
  const restored = sixth.store.restore(key, dismissed.savedCount);
  assert.equal(restored.count, 14);
  assert.equal(Object.keys(restored.store.snapshot().counters).length, 1);
});

test("trash expires at exactly thirty days", () => {
  assert.equal(typeof core.isTrashExpired, "function");
  const now = Date.parse("2026-07-29T12:00:00.000Z");
  assert.equal(core.isTrashExpired("2026-06-29T12:00:00.001Z", now, 30 * 86400000), false);
  assert.equal(core.isTrashExpired("2026-06-29T12:00:00.000Z", now, 30 * 86400000), true);
  assert.equal(core.isTrashExpired("not-a-date", now, 30 * 86400000), false);
});

test("frequency state keeps dual hashes and prunes least recently used counters at 4096", () => {
  let store = new FrequencyStore();
  for (let i = 0; i < 4097; i += 1) store = store.record("entry-" + i).store;
  const snapshot = store.snapshot();
  assert.equal(Object.keys(snapshot.counters).length, 4096);
  assert.equal(snapshot.counters[hashesFor("entry-0").key], undefined);
  assert.equal(snapshot.version, 3);
  assert.equal(typeof snapshot.counters[hashesFor("entry-4096").key].first, "string");
});

test("candidate generation is deterministic and covers exactly the manifest's managed commands", () => {
  const first = stableStringify(buildCandidate());
  const second = stableStringify(buildCandidate());
  const candidate = JSON.parse(first);
  assert.equal(first, second);
  assert.deepEqual(candidate.commands.map((entry) => entry.internalId).sort(), manifest.managedIdentities.slice().sort());
});

test("candidate contains the accepted utility set without Moonlander shortcuts", () => {
  const commands = buildCandidate().commands;
  const byIdentity = new Map(commands.map((entry) => [entry.internalId, entry]));
  [
    "canonical.html-sanitizer", "canonical.dispatcher",
    "canonical.markdown-render", "canonical.pygments-highlight", "canonical.ocr",
    "canonical.copy-json", "canonical.paste-json", "canonical.regex-search", "canonical.smart-title",
    "canonical.toggle-case", "canonical.show-frequent", "canonical.copy-and-search",
  ].forEach((identity) => assert.equal(byIdentity.has(identity), true));
  assert.deepEqual(byIdentity.get("canonical.show-frequent").globalShortcuts, ["meta+shift+f"]);
  assert.deepEqual(byIdentity.get("canonical.copy-and-search").globalShortcuts, []);
  assert.deepEqual(byIdentity.get("canonical.smart-title").globalShortcuts, []);
  assert.deepEqual(byIdentity.get("canonical.toggle-case").globalShortcuts, []);
  assert.equal(stableStringify(commands).match(/F(?:13|19|22)/i), null);
});

test("public manifest covers the exact generated canonical identities", () => {
  assert.deepEqual(
    buildCandidate().commands.map((entry) => entry.internalId).sort(),
    canonical.map((entry) => entry.identity).sort(),
  );
});
