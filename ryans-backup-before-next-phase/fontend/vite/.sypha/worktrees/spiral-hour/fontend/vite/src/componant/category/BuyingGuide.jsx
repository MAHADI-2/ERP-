import { useEffect, useMemo, useState } from "react";
import {
    BadgeCheck,
    Check,
    ChevronDown,
    CircleHelp,
    ClipboardCheck,
    Layers3,
    PackageCheck,
    ShieldCheck,
    ShoppingBag,
    Sparkles,
} from "lucide-react";
import API from "../../services/api";
import {
    categoryRootFamilies,
    categorySpecificFamilies,
    getGuideProfile,
} from "./categoryGuideData";

const slugify = (value = "") => String(value)
    .toLowerCase()
    .trim()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const findCategoryPath = (nodes, slug, parents = []) => {
    for (const node of nodes || []) {
        const path = [...parents, node];
        if (node.slug === slug || slugify(node.name) === slug) return path;
        const match = findCategoryPath(node.children, slug, path);
        if (match) return match;
    }
    return null;
};

const gatherBrands = (node) => {
    const brands = new Map();
    const visit = (category) => {
        for (const brand of category?.brands || []) {
            if (brand?.name) brands.set(brand.slug || brand.name, brand);
        }
        category?.children?.forEach(visit);
    };
    visit(node);
    return [...brands.values()].slice(0, 8);
};

const resolveFamily = (slug) => {
    const key = slugify(slug);
    if (categorySpecificFamilies[key]) return categorySpecificFamilies[key];
    if (categoryRootFamilies[key]) return categoryRootFamilies[key];
    return null;
};

const commonFaqs = (categoryName) => [
    {
        question: `How should I compare ${categoryName} prices?`,
        answer: "Compare the exact model, configuration, included items, availability, and written warranty terms. A lower price is meaningful only when the products and seller terms are comparable.",
    },
    {
        question: "What should I confirm about warranty and service?",
        answer: "Ask for the warranty provider, duration, coverage, exclusions, proof requirements, and local service process for the exact model.",
    },
    {
        question: "Are the listed specifications and prices guaranteed?",
        answer: "Product details, prices, and availability can change. Confirm the current information on the product page and with the seller before ordering.",
    },
];

const SectionHeading = ({ eyebrow, title, description, id }) => (
    <div className="mb-4">
        <p className="text-[10px] md:text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">{eyebrow}</p>
        <h3 id={id} className="mt-1 text-base md:text-lg font-extrabold tracking-tight text-slate-950">{title}</h3>
        {description && <p className="mt-1 max-w-3xl text-xs md:text-xs md:text-sm leading-5 text-slate-600">{description}</p>}
    </div>
);

const BuyingGuide = ({ category, categoryName: providedCategoryName }) => {
    const routeSlug = slugify(typeof category === "string" ? category : category?.slug || category?.name || "");
    const [menu, setMenu] = useState([]);
    const [openFaq, setOpenFaq] = useState(0);

    useEffect(() => {
        let isCurrentRequest = true;
        API.get("/categories/menu")
            .then((response) => {
                if (!isCurrentRequest) return;
                const data = response.data?.data;
                setMenu(Array.isArray(data) ? data : []);
            })
            .catch(() => {});

        return () => {
            isCurrentRequest = false;
        };
    }, [routeSlug]);

    const categoryPath = useMemo(() => findCategoryPath(menu, routeSlug), [menu, routeSlug]);
    const selectedCategory = categoryPath?.[categoryPath.length - 1];
    const slugLabel = routeSlug
        .split("-")
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ");
    const resolvedCategoryName = providedCategoryName
        || (typeof category === "string" ? selectedCategory?.name || slugLabel : category?.name || selectedCategory?.name || slugLabel)
        || "Product";
    const family = resolveFamily(routeSlug);
    const guide = getGuideProfile(family);
    const hasGuide = guide !== null && guide !== undefined;
    const brands = useMemo(
        () => selectedCategory ? gatherBrands(selectedCategory) : [],
        [selectedCategory]
    );
    const faqs = hasGuide ? [...guide.faqs, ...commonFaqs(resolvedCategoryName)] : [];

    return (
        <section className="mx-auto mt-8 w-full max-w-4xl space-y-6 px-4 sm:px-6 lg:px-8" aria-labelledby="buying-guide-title">
            {hasGuide ? (
                <>
                    <header className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
                        <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                            E-sy Ecom buying guide
                        </p>
                        <h2 id="buying-guide-title" className="mt-2 text-lg font-extrabold tracking-tight text-slate-950 sm:text-xl">
                            {resolvedCategoryName} buying guide in Bangladesh
                        </h2>
                        <p className="mt-2 max-w-3xl text-xs md:text-xs md:text-sm leading-5 text-slate-600">{guide.intro}</p>
                    </header>

                    <section aria-labelledby="category-types-title">
                        <SectionHeading
                            id="category-types-title"
                            eyebrow="Explore your options"
                            title={`Types of ${resolvedCategoryName} available`}
                            description="Product types can differ in features and intended use. Compare the exact model details before choosing."
                        />
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            {guide.types.map(([name, detail]) => (
                        <article key={name} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                            <span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
                                <Layers3 className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <h4 className="mt-3 text-xs md:text-sm font-bold text-slate-900">{name}</h4>
                            <p className="mt-1 text-xs md:text-sm leading-5 text-slate-600">{detail}</p>
                            <p className="mt-3 border-t border-slate-100 pt-2 text-[10px] md:text-xs leading-5 text-slate-500">
                                <strong className="text-slate-700">Best for:</strong> Buyers whose intended use matches these features.
                            </p>
                        </article>
                    ))}
                </div>
            </section>

            {brands.length > 0 && (
                <section aria-labelledby="category-brands-title">
                    <SectionHeading
                        id="category-brands-title"
                        eyebrow="Brand comparison"
                        title={`Popular ${resolvedCategoryName} brands`}
                        description="These brands are associated with this category in the current catalog. Compare individual models and configurations; brand names alone do not guarantee a particular feature or warranty."
                    />
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {brands.map((brand) => (
                            <article key={brand.slug || brand.name} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                                <h4 className="text-sm font-bold text-slate-900">{brand.name}</h4>
                                <p className="mt-2 text-xs md:text-sm leading-5 text-slate-600">
                                    Review {brand.name}'s specific {resolvedCategoryName.toLowerCase()} model range, key specifications, included items, and available configurations.
                                </p>
                                <p className="mt-2 text-xs leading-5 text-slate-500">
                                    Compare current model features, local availability, and written warranty or service terms before choosing.
                                </p>
                            </article>
                        ))}
                    </div>
                </section>
            )}

            <section aria-labelledby="category-use-cases-title">
                <SectionHeading
                    id="category-use-cases-title"
                    eyebrow="Choose by your needs"
                    title="Choose by how you plan to use it"
                    description="Start with the task you need the product to perform, then prioritize specifications that support that use."
                />
                <div className="grid gap-3 md:grid-cols-3">
                    {guide.useCases.map(([title, detail]) => (
                        <article key={title} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                            <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                                <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                                {title}
                            </h4>
                            <p className="mt-2 text-xs md:text-sm leading-5 text-slate-600">{detail}</p>
                        </article>
                    ))}
                </div>
            </section>

            <section aria-labelledby="category-checklist-title">
                <SectionHeading
                    id="category-checklist-title"
                    eyebrow="Before you order"
                    title={`What to check before buying a ${resolvedCategoryName}`}
                    description="Use this checklist to compare product pages consistently and confirm details that matter for your setup."
                />
                <div className="grid gap-3 sm:grid-cols-2">
                    {guide.checks.map(([title, detail]) => (
                        <article key={title} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                            <ClipboardCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
                            <div>
                                <h4 className="text-sm font-bold text-slate-900">{title}</h4>
                                <p className="mt-1 text-xs md:text-sm leading-5 text-slate-600">{detail}</p>
                            </div>
                        </article>
                    ))}
                </div>
            </section>

            <section aria-labelledby="category-budget-title">
                <SectionHeading
                    id="category-budget-title"
                    eyebrow="Plan your budget"
                    title="Price range & budget guide"
                    description="These are relative buying tiers, not fixed market prices. Use the live product listings to compare current configurations and availability."
                />
                <div className="grid gap-3 md:grid-cols-3">
                    {guide.priceLevels.map(([level, detail]) => (
                        <article key={level} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">{level}</p>
                            <p className="mt-2 text-xs md:text-sm leading-5 text-slate-600">{detail}</p>
                        </article>
                    ))}
                </div>
            </section>

            <section aria-labelledby="category-comparison-title">
                <SectionHeading
                    id="category-comparison-title"
                    eyebrow="Compare specifications"
                    title={`${resolvedCategoryName} specification comparison`}
                    description="Check the exact specification and its real-world relevance instead of comparing labels in isolation."
                />
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                    <table className="w-full min-w-[640px] text-left text-sm">
                        <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-600">
                            <tr>
                                <th scope="col" className="px-3 py-2">Specification</th>
                                <th scope="col" className="px-3 py-2">What to compare</th>
                                <th scope="col" className="px-3 py-2">Why it matters</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {guide.comparisons.map(([feature, compare, why]) => (
                                <tr key={feature}>
                                    <th scope="row" className="px-3 py-2 font-semibold text-slate-800">{feature}</th>
                                    <td className="px-3 py-2 text-slate-600">{compare}</td>
                                    <td className="px-3 py-2 text-slate-600">{why}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>

            <section aria-labelledby="category-accessories-title">
                <SectionHeading
                    id="category-accessories-title"
                    eyebrow="Complete your setup"
                    title={`Useful ${resolvedCategoryName} accessories`}
                    description="Check compatibility and package contents before purchasing accessories separately."
                />
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {guide.accessories.map((item) => (
                        <article key={item} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                            <ShoppingBag className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                            <p className="text-xs md:text-sm leading-5 text-slate-600">{item}</p>
                        </article>
                    ))}
                </div>
            </section>

            <section className="grid gap-4 lg:grid-cols-2" aria-label="Warranty and support guidance">
                <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <h3 className="flex items-center gap-2 text-sm md:text-base font-bold text-slate-900">
                        <BadgeCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                        Warranty & after-sales support
                    </h3>
                    <p className="mt-2 text-xs md:text-sm leading-5 text-slate-600">
                        Confirm the warranty provider, coverage period, parts and labor terms, exclusions, and service process for the exact model. Ask whether installation or registration is required and keep the purchase documentation.
                    </p>
                </article>
                <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <h3 className="flex items-center gap-2 text-sm md:text-base font-bold text-slate-900">
                        <ShieldCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                        Shop with confidence
                    </h3>
                    <p className="mt-2 text-xs md:text-sm leading-5 text-slate-600">
                        Compare exact product details, current price, availability, and seller-provided terms before placing an order. This guide is educational and does not add guarantees or service policies beyond those shown with a product.
                    </p>
                </article>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4" aria-labelledby="category-faq-title">
                <div className="mb-3">
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">Helpful answers</p>
                    <h3 id="category-faq-title" className="mt-1 text-base md:text-lg font-extrabold text-slate-950">Frequently asked questions</h3>
                </div>
                <div className="divide-y divide-slate-100">
                    {faqs.map(({ question, answer }, index) => {
                        const isOpen = openFaq === index;
                        const answerId = `buying-guide-faq-answer-${index}`;
                        return (
                            <div key={question} className="py-1">
                                <button
                                    type="button"
                                    aria-expanded={isOpen}
                                    aria-controls={answerId}
                                    onClick={() => setOpenFaq(isOpen ? -1 : index)}
                                    className="flex w-full items-center justify-between gap-4 py-3 text-left text-xs md:text-sm font-bold text-slate-800 hover:text-emerald-700"
                                >
                                    <span className="flex items-center gap-2">
                                        <CircleHelp className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                                        {question}
                                    </span>
                                    <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                                </button>
                                {isOpen && (
                                    <p id={answerId} className="pb-2 pl-5 text-xs md:text-sm leading-5 text-slate-600">{answer}</p>
                                )}
                            </div>
                        );
                    })}
                </div>
            </section>

            <p className="flex items-center gap-2 pb-2 text-xs leading-5 text-slate-500">
                <PackageCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                Product specifications, included accessories, pricing, and warranty details vary by model; verify them on the product listing.
            </p>
            </>
            ) : (
                <div className="mt-6 rounded-xl border border-slate-200 bg-amber-50 p-4 shadow-sm">
                    <p className="text-sm leading-6 text-amber-800">Buying guide for this category is currently being updated.</p>
                </div>
            )}
        </section>
    );
};

export default BuyingGuide;
