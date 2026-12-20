import fs from 'fs';

const p = 'fontend/vite/src/componant/navbar.jsx';
fs.writeFileSync(p, `
{accountMenuOpen && (
  <div className="absolute right-0 mt-2 w-48 bg-white border border-slate-200 rounded-xl shadow-lg py-2 text-slate-900 z-50">
    {adminItems.map((item) => {
      const Icon = item.icon;
      return (
        <Link
          key={item.key}
          to={item.to}
          onClick={() => setAccountMenuOpen(false)}
          className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium hover:bg-emerald-50 hover:text-emerald-700 transition-colors"
        >
          <Icon className="w-4 h-4 text-emerald-600" />
          {item.label}
        </Link>
      );
    })}
    <div className="h-px bg-slate-100 my-1"></div>
    <button
      type="button"
      onClick={() => { logout(); setAccountMenuOpen(false); navigate("/login"); }}
      className="flex w-full items-center gap-2 px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors"
    >
      <LogOut className="w-4 h-4 text-red-600" />
      Logout
    </button>
  </div>
)};
`);
},