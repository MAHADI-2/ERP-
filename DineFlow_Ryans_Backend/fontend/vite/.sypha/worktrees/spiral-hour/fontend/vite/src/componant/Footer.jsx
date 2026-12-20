import { ArrowUpRight, Headphones, MapPin, Phone } from "lucide-react";
import { Link } from "react-router-dom";

const currentYear = new Date().getFullYear();

const Footer = () => (
    <footer className="mt-12 bg-[#0b132b] text-slate-300">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:gap-8 lg:px-8">
            <div className="sm:col-span-2 lg:col-span-1">
                <Link to="/" className="inline-flex items-center gap-1 text-2xl font-black tracking-wide text-white">
                    Esy <span className="rounded bg-emerald-500 px-1.5 text-[#0b132b]">Ecom</span>
                </Link>
                <p className="mt-4 max-w-sm text-sm leading-6 text-slate-400">
                    আপনার দৈনন্দিন কাজ, পড়াশোনা ও বিনোদনের জন্য প্রয়োজনীয় প্রযুক্তি—সহজ কেনাকাটা ও নির্ভরযোগ্য সহায়তায়।
                </p>
            </div>

            <div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-white">Shop</h2>
                <ul className="mt-4 space-y-3 text-sm">
                    <li><Link className="transition hover:text-emerald-400" to="/category/laptop">Laptops</Link></li>
                    <li><Link className="transition hover:text-emerald-400" to="/category/mobile">Mobile phones</Link></li>
                    <li><Link className="transition hover:text-emerald-400" to="/all-categories">All categories</Link></li>
                </ul>
            </div>

            <div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-white">Customer care</h2>
                <p className="mt-4 text-sm leading-6 text-slate-400">
                    পণ্য বা অর্ডার সম্পর্কে জানতে আমাদের সাপোর্ট টিমে কল করুন।
                </p>
                <a
                    href="tel:16810"
                    className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-[#0b132b] transition hover:bg-emerald-400"
                >
                    <Phone className="h-4 w-4" />
                    <span>16810</span>
                    <ArrowUpRight className="h-4 w-4" />
                </a>
            </div>

            <div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-white">Visit us</h2>
                <div className="mt-4 flex items-start gap-3 text-sm leading-6 text-slate-400">
                    <MapPin className="mt-1 h-5 w-5 shrink-0 text-emerald-400" />
                    <span>বাংলাদেশজুড়ে আমাদের শাখা ও অনলাইন স্টোর থেকে কেনাকাটা করুন।</span>
                </div>
                <Link
                    to="/all-categories"
                    className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-white transition hover:text-emerald-400"
                >
                    <Headphones className="h-4 w-4" />
                    Browse our store
                    <ArrowUpRight className="h-4 w-4" />
                </Link>
            </div>
        </div>

        <div className="border-t border-white/10">
            <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-4 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
                <p>© {currentYear} Esy Ecom. All rights reserved.</p>
                <a href="tel:16810" className="inline-flex min-h-11 items-center gap-2 hover:text-white">
                    <Phone className="h-4 w-4 text-emerald-400" />
                    Need help? Call 16810
                </a>
            </div>
        </div>
    </footer>
);

export default Footer;
