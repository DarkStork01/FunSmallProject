// Prepares the MetaTrader 5 connection. Run it once: npm run mt5:setup
// MetaTrader can only be controlled from Python, so this downloads Python and MetaQuotes' own package
// into bot/mt5/python. Nothing is installed on the computer itself: to undo it, delete that folder.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

// Fixed versions with their SHA-256 checksums, so a damaged or swapped download is refused.
// The two packages are built for this Python version (3.14): update all three together.
const FILES = [
  {
    url: 'https://www.python.org/ftp/python/3.14.11/python-3.14.11-embed-amd64.zip',
    sha256: '52b9775fe08eb7344068fb2ea161482cd78fdccbbe921603271cd60aaaec5964',
  },
  {
    url: 'https://files.pythonhosted.org/packages/74/e2/494516771374b43060c1b778b371cba53d576abd3aee1275eecd73896e3b/numpy-2.5.5-cp314-cp314-win_amd64.whl',
    sha256: '20145b11776d2f7570cd61351b156a51d3a341822282095baa819d87272bc710',
  },
  {
    url: 'https://files.pythonhosted.org/packages/bd/7e/5f1ca5f564c7d7552c9706c976de05b594b61d82ae09a189c69662230fbc/metatrader5-5.0.6231-cp314-cp314-win_amd64.whl',
    sha256: '9a63f026072479298be0d0cbc1a878d4f659aff2e18280a4128843dbb425841b',
  },
];

const folder = path.join(__dirname, 'python');
const removeFolder = () => fs.promises.rm(folder, { recursive: true, force: true, maxRetries: 5 });
const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'); // comes with Windows, also opens .zip

async function download({ url, sha256 }) {
  const name = path.basename(url);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download ${name}: the server answered ${response.status}.`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (crypto.createHash('sha256').update(bytes).digest('hex') !== sha256) {
    throw new Error(`${name} is not the expected file (wrong checksum), so it was not used. Try again.`);
  }
  console.log(`Downloaded ${name}`);
  return { name, bytes };
}

async function main() {
  if (process.platform !== 'win32') throw new Error('MetaTrader 5 can only be controlled on Windows.');
  console.log('Downloading Python and the MetaTrader 5 package (about 25 MB)...');
  const files = await Promise.all(FILES.map(download));

  try {
    // Windows refuses to open a program for writing while it runs. Find out before deleting anything.
    fs.closeSync(fs.openSync(path.join(folder, 'python.exe'), 'r+'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw new Error('The old copy is in use. Stop the bot, then run this again.');
  }
  await removeFolder();
  try {
    fs.mkdirSync(folder);
    for (const { name, bytes } of files) {
      fs.writeFileSync(path.join(folder, name), bytes);
      execFileSync(tar, ['-xf', name], { cwd: folder }); // no full path: tar cannot read every letter in those
      fs.rmSync(path.join(folder, name));
    }
    execFileSync(path.join(folder, 'python.exe'), ['-I', '-c', 'import MetaTrader5']); // proves that it works
    fs.writeFileSync(path.join(folder, 'ready'), ''); // bot/mt5.js looks for this
  } catch (err) {
    await removeFolder(); // never leave half a copy behind
    throw err;
  }
  console.log('Ready. Choose "MetaTrader 5 demo" on the Bot page.');
}

main().catch((err) => {
  console.error(`Setup failed: ${err.cause?.message || err.message}`);
  process.exitCode = 1;
});
