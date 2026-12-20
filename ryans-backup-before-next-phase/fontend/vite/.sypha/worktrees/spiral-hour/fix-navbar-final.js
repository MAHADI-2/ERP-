import fs from 'fs';

const p = 'fontend/vite/src/componant/navbar.jsx';
const newSection = [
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

// Write new file
fs.writeFileSync(p, newSection, 'utf8');
console.log('Fixed!');
