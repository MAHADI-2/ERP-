import { Link } from "react-router-dom";
import { ArrowUpRight, MapPin, Phone } from "lucide-react";

const branches = [
    {
        name: "DHAKA - BANANI",
        address: "House # 12, Road # 11, Block # B, Banani, Dhaka-1213",
        sales: "01712345678",
        service: "01712345679",
    },
    {
        name: "DHAKA - IDB BHABAN",
        address: "123/5 BCS Computer City, Agargaon, Dhaka",
        sales: "01712345680",
        service: "01712345681",
    },
    {
        name: "DHAKA - UTTARA",
        address: "House Building, 11 Sonargaon Janapath, Sector 7, Uttara, Dhaka-1230",
        sales: "01712345682",
        service: "01712345683",
    },
    {
        name: "DHAKA - SHANTINAGAR",
        address: "BCS Laptop Bazar, 145 Shantinagar, Dhaka",
        sales: "01712345684",
        service: "01712345685",
    },
    {
        name: "CTG - AGRABAD",
        address: "472 Sheikh Mujib Road, Chowmuhani, Agrabad, Chattogram",
        sales: "01712345686",
        service: "01712345687",
    },
    {
        name: "CTG - YUNUSCO CENTER",
        address: "Yunusco City Center, GEC Circle, Chattogram",
        sales: "01712345688",
        service: "01712345689",
    },
    {
        name: "BARISHAL",
        address: "125 Sadar Road, Kakolimor, Barishal",
        sales: "01712345690",
        service: "01712345691",
    },
    {
        name: "SYLHET - ZINDABAZAR",
        address: "Zindabazar, Sylhet",
        sales: "01712345692",
        service: "01712345693",
    },
];

const Content = () => {
    return (
        <section className="mx-auto my-8 w-full max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid gap-4 md:grid-cols-3">
                <article className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-700">ECOM</p>
                    <h2 className="mt-2 text-lg font-bold leading-snug text-slate-900">Technology for everyday life</h2>
                    <p className="mt-2 text-sm leading-6 text-slate-600">
                        Browse laptops, phones, desktops, monitors and accessories for home, study or work.
                    </p>
                </article>
                <article className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-700">Make the right choice</p>
                    <h2 className="mt-2 text-lg font-bold leading-snug text-slate-900">Compare before you buy</h2>
                    <p className="mt-2 text-sm leading-6 text-slate-600">
                        Check product details and prices, and contact our team if you need help choosing.
                    </p>
                </article>
                <article className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-700">Here to help</p>
                    <h2 className="mt-2 text-lg font-bold leading-snug text-slate-900">Questions about an order?</h2>
                    <p className="mt-2 text-sm leading-6 text-slate-600">
                        Talk to customer support at <a className="font-semibold text-emerald-700 hover:underline" href="tel:123456">123456</a> for assistance.
                    </p>
                </article>
            </div>

            <div className="mb-4 mt-10 flex flex-col gap-1 border-b border-slate-200 pb-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-700">Visit us</p>
                    <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900">Find a nearby branch</h2>
                </div>
                <p className="text-sm text-slate-500">Branch details and directions</p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {branches.map((b, i) => (
                    <div
                        key={i}
                        className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 text-sm leading-relaxed text-slate-700 transition hover:border-emerald-200 hover:shadow-sm"
                    >
                        <h3 className="font-bold uppercase tracking-wide text-slate-900">{b.name}</h3>
                        <p className="mt-2 flex items-start gap-2 text-xs leading-5 text-slate-600">
                            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                            <span className="break-words">{b.address}</span>
                        </p>
                        <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-xs">
                            <a className="flex items-center gap-2 text-slate-600 hover:text-emerald-700" href={`tel:${b.sales}`}>
                                <Phone className="h-3.5 w-3.5 text-emerald-700" /> Sales: {b.sales}
                            </a>
                            <a className="flex items-center gap-2 text-slate-600 hover:text-emerald-700" href={`tel:${b.service}`}>
                                <Phone className="h-3.5 w-3.5 text-emerald-700" /> Service: {b.service}
                            </a>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
                            <a
                                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.address)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                            >
                                Directions <ArrowUpRight className="h-3.5 w-3.5" />
                            </a>
                            <Link
                                to={`/branch/${i}`}
                                className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-slate-600 hover:text-emerald-700"
                            >
                                Branch details <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                        </div>
                    </div>
                ))}
            </div>
        </section>
    );
};

export default Content;