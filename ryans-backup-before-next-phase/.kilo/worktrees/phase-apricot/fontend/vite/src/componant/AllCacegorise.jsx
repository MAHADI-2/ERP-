import { useState, useEffect } from "react";
import API from "../services/api";
import { Link, useNavigate } from "react-router-dom";
import CategoryIcon from "./CategoryIcon";

const AllCacegorise = () => {
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const navigate = useNavigate();

    useEffect(() => {
        const fetchCategories = async () => {
            try {
                const response = await API.get("/categories");
                const data = Array.isArray(response.data?.data) ? response.data.data : [];
                setCategories(data);
                setLoading(false);
            } catch (error) {
                setLoading(false);
            }
        };
        fetchCategories();
    }, []);

    if (loading) return <p className="text-center py-10">Loading...</p>;

    return (
        <div className="max-w-7xl mx-auto px-4 py-6">
            <h2 className="inline-block bg-black text-white text-sm font-bold px-4 py-1 mb-4">Product Categories</h2>

            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
                {categories.map((c) => (
                    <Link
                        key={c._id}
                        to={`/category/${c.slug}`}
                        className="border rounded-md p-4 text-center cursor-pointer hover:shadow-lg transition bg-white block"
                    >
                        <div className="flex items-center justify-center mb-2 w-full h-10 rounded-lg bg-emerald-50">
                            <CategoryIcon category={c} size={36} />
                        </div>
                        <p className="text-sm font-medium">{c.name}</p>
                    </Link>
                ))}
            </div>
        </div>
    );
};

export default AllCacegorise;
