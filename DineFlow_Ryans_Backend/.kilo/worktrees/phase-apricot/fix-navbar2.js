import fs from 'fs';

const p = 'fontend/vite/src/componant/navbar.jsx';
let c = fs.readFileSync(p, 'utf8').split('\n');

// Lines 487-518 (0-indexed 486-517) need to be replaced
// Current broken start
const brokenStart = c[486]; // {adminItems.map((item) => (
const brokenEnd = c[517]; // )}

// The correct content to replace lines 487-518
const fixLines = [
  '{adminItems.map((item) => {',
  '  const Icon = item.icon;',
  '  return (',
  '    <Link',
  '      key={item.key}',
  '      to={item.to}',
  "      onClick={() => setAccountMenuOpen(false)}",
  '      className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium hover:bg-emerald-50 hover:text-emerald-700 transition-colors"',
  '    >',
  '      <Icon className="w-4 h-4 text-emerald-600" />',
  '      {item.label}',
  '    </Link>',
  '  );',
  ')});',
];

c.splice(486, 32, ...fixLines);
fs.writeFileSync(p, c.join('\n'), 'utf8');
console.log('Fixed navbar.jsx');
