import fs from 'fs';

const p = 'fontend/vite/src/componant/navbar.jsx';
let c = fs.readFileSync(p, 'utf8').split('\n');

// Replace lines 487-510 with the correct code
// Line numbers are 1-indexed, so index = lineNumber - 1
const correctStart = 487 - 1; // 0-indexed
const correctEnd = 510 - 1; // 0-indexed

const newBlock = [
  '{adminItems.map((item) => {',
  '  const Icon = item.icon;',
  '  return (',
  '    <Link',
  '      key={item.key}',
  '      to={item.to}',
  '      onClick={() => setAccountMenuOpen(false)}',
  '      className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium hover:bg-emerald-50 hover:text-emerald-700 transition-colors"',
  '    >',
  '      <Icon className="w-4 h-4 text-emerald-600" />',
  '      {item.label}',
  '    </Link>',
  '  );',
  '});',
  '          </div>',
  '        </div>',
  '      </div>',
  '    </header>',
  '  );',
  '};',
  '',
].join('\n');

c.splice(correctStart, correctEnd - correctStart + 1, newBlock);
fs.writeFileSync(p, c.join('\n'), 'utf8');
console.log('Fixed navbar.jsx');
