import fs from 'fs';
import path from 'path';

const f = path.resolve('fontend', 'vite', 'src', 'componant', 'navbar.jsx');
let content = fs.readFileSync(f, 'utf8');

const old = '<item.icon className="w-4 h-4 text-emerald-600" />';
const newText = '{adminItems.map((item) => { const Icon = item.icon; return (<Link key={item.key} to={item.to} onClick={() => setAccountMenuOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium hover:bg-emerald-50 hover:text-emerald-700 transition-colors"><Icon className="w-4 h-4 text-emerald-600" />{item.label}</Link>); })}';

if (content.includes(old)) {
  content = content.replace(old, newText);
  fs.writeFileSync(f, content, 'utf8');
  console.log('Fixed navbar.jsx');
} else {
  console.log('Pattern not found');
}
