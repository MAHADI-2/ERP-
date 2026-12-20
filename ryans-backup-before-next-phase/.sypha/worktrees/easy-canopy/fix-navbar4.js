import fs from 'fs';

const p = 'fontend/vite/src/componant/navbar.jsx';
let c = fs.readFileSync(p, 'utf8').split('\n');

// Current state (lines 487-501, 1-indexed)
// 487: {adminItems.map((item) => ({
// 488:   const Icon = item.icon;
// 489:   return (
// ...
// 500:   });
// 501: });

// Replace with correct structure
const correct = [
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
  '});',
  '          </div>',
  '        </div>',
  '      </div>',
  '    </header>',
  '  );',
  '});',
  '};',
  '',
];

// Replace lines 487-510 (indices 486-509)
c.splice(486, 24, ...correct);
fs.writeFileSync(p, c.join('\n'), 'utf8');
console.log('Fixed navbar.jsx');
