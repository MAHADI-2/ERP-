import { Link } from "react-router-dom";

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
        <section className="mx-auto my-10 w-full max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="space-y-4">
                <h1 className="text-2xl md:text-3xl font-bold text-gray-900 leading-tight">
                    Bangladesh's Largest Tech Retailer - The Right Tech, The Right Price, Right Now.
                </h1>
                <p className="text-gray-600 text-base leading-relaxed">
                    From a student buying their first laptop to a business outfitting an entire office - Ryans has been Bangladesh's most trusted destination for genuine technology products for over 2 decades. Whether you're shopping online or visiting one of our 20+ branches nationwide, you'll find the ideal product, at the ideal price, backed by real after-sales support.
                </p>
                <p className="text-gray-600 text-base leading-relaxed">
                    Find the right technology for study, work, gaming, business, and home use at Ryans. Shop online or visit a nearby branch for laptops, PCs, monitors, networking products, STARLINK, appliances, and more with EMI, cash on delivery, and dependable support.
                </p>
            </div>

            <div className="mt-8">
                <h2 className="text-2xl md:text-3xl font-bold text-gray-900 leading-tight">
                    Find the Laptop That Fits Your Life
                </h2>
                <p className="text-gray-600 text-base leading-relaxed">
                    Whether you're a student, professional, or gamer, Esy E-com has the perfect laptop for you. Explore our wide range of laptops from top brands, featuring the latest technology and specifications to meet your needs. Shop with confidence and enjoy the best prices in Bangladesh.
                </p>
            </div>

            <div className="mt-8">
                <h2 className="text-2xl md:text-3xl font-bold text-gray-900 leading-tight">
                    Explore Our Extensive Product Range
                </h2>
                <p className="text-gray-600 text-base leading-relaxed">
                    At Esy E-com, we offer a comprehensive selection of technology products, including laptops, desktops, monitors, networking equipment, and more. Our commitment to quality and customer satisfaction ensures that you receive genuine products at competitive prices. Discover the latest tech trends and innovations with us.
                </p>
            </div>

            <div className="mt-10">
                <h2 className="text-2xl md:text-3xl font-bold text-gray-900 leading-tight">
                    Visit a Branch
                </h2>
                <p className="mt-2 text-gray-600">
                    Find a nearby branch and contact the sales or service team directly.
                </p>
            </div>

            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-6">
                {branches.map((b, i) => (
                    <div
                        key={i}
                        className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 text-sm leading-relaxed text-slate-700 shadow-sm"
                    >
                        <h3 className="font-bold uppercase text-slate-900">{b.name}</h3>
                        <p className="mt-2 break-words">{b.address}</p>
                        <p className="mt-2 break-all">
                            Sales: <span className="font-medium text-emerald-700">{b.sales}</span>
                            <br />
                            Service: <span className="font-medium text-emerald-700">{b.service}</span>
                        </p>
                        <a
                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.address)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-3 inline-block min-h-11 py-3 font-semibold text-emerald-700 underline"
                        >
                            See in Map
                        </a>
                        <Link
                            to={`/branch/${i}`}
                            className="mt-3 inline-block min-h-11 py-3 font-semibold text-emerald-700 underline"
                        >
                            Go for Branch details
                        </Link>
                    </div>
                ))}
            </div>
        </section>
    );
};

export default Content;