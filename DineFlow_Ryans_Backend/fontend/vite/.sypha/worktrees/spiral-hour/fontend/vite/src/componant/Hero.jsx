import { useState, useEffect } from "react";
import API from "../services/api";
import slider1 from "../assets/slider1.webp";
import slider2 from "../assets/slider2.webp";
import slider3 from "../assets/slider3.webp";
import left1 from "../assets/lefside1.webp";
import left2 from "../assets/leftside2.webp";

const slides = [slider1, slider2, slider3];
const leftSide = [left1, left2];

const Hero = () => {
    const [sideBanner, setSideBanner] = useState([]);
    const [current, setCurrent] = useState(0);
    const [paused, setPaused] = useState(false);

    // side banners from backend
    useEffect(() => {
        const fetchBanners = async () => {
            try {
                const response = await API.get("/banners");
                const allBanners = Array.isArray(response.data?.data) ? response.data.data : [];
                setSideBanner(allBanners.filter((item) => item.position === "side"));
            } catch (error) {
                console.error("Error fetching data:", error);
            }
        };
        fetchBanners();
    }, []);

    // auto slide every 4 seconds (stops while mouse is over the slider)
    useEffect(() => {
        if (paused) return;
        const timer = setInterval(() => {
            setCurrent((prev) => (prev + 1) % slides.length);
        }, 4000);
        return () => clearInterval(timer);
    }, [paused]);





    const prev = () => setCurrent((c) => (c - 1 + slides.length) % slides.length);
    const next = () => setCurrent((c) => (c + 1) % slides.length);

    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                {/* Slider (Boro ongsho) */}
                <div
                    className="relative overflow-hidden rounded-md lg:col-span-2"
                    onMouseEnter={() => setPaused(true)}
                    onMouseLeave={() => setPaused(false)}
                >
                    <div
                        className="flex transition-transform duration-500 ease-in-out"
                        style={{ transform: `translateX(-${current * 100}%)` }}
                    >
                        {slides.map((src, i) => (
                            <img
                                key={i}
                                src={src}
                                alt={`Slide ${i + 1}`}
                                className="h-auto w-full shrink-0 aspect-[16/7] object-cover"
                            />
                        ))}
                    </div>

                    {/* arrows */}
                    <button
                        onClick={prev}
                        aria-label="Previous slide"
                        className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/70 text-white w-9 h-9 rounded-full text-xl"
                    >
                        ‹
                    </button>
                    <button
                        onClick={next}
                        aria-label="Next slide"
                        className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/70 text-white w-9 h-9 rounded-full text-xl"
                    >
                        ›
                    </button>

                    {/* dots */}
                    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-2">
                        {slides.map((_, i) => (
                            <button
                                key={i}
                                onClick={() => setCurrent(i)}
                                aria-label={`Go to slide ${i + 1}`}
                                className={`h-2.5 rounded-full transition-all ${
                                    i === current ? "w-6 bg-white" : "w-2.5 bg-white/60"
                                }`}
                            />
                        ))}
                    </div>
                </div>

                {/* Side banners (Pashe) */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
                    {leftSide.map((image, i) => (
                        <div key={i} className="overflow-hidden rounded-md">
                            <img
                                src={image}
                                alt={`Featured promotion ${i + 1}`}
                                className="h-auto w-full aspect-[2/1] object-cover"
                            />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};

export default Hero;