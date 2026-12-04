import "../../assets/dist/css/adminlte.min.css";
import "../../styles/theme.css";
import "./dashboard.css";
import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useDispatch } from "react-redux";
import PageNavBar from "../../components/PageNavBar";
import PageSideBar from "../../components/PageSideBar";
import { useGetBlocksQuery } from "./pages/blocks/blockApiSlice";
import { useGetMerchantsQuery } from "./pages/merchants/merchantApiSlice";
import { setBlocks } from "./pages/blocks/blockSlice";
import { setMerchants } from "./pages/merchants/merchantSlice";
import { Chart as ChartJS, BarElement, Legend, Tooltip } from "chart.js";

// Shared look for every chart in the dashboard.
ChartJS.register(BarElement, Legend, Tooltip);
ChartJS.defaults.font.family = '"Inter", "Segoe UI", system-ui, sans-serif';
ChartJS.defaults.font.size = 12;
ChartJS.defaults.color = "#8b97ab"; // readable on light and dark
ChartJS.defaults.borderColor = "rgba(148, 163, 184, 0.18)";
ChartJS.defaults.plugins.legend.labels.usePointStyle = true;
ChartJS.defaults.plugins.legend.labels.boxWidth = 8;
ChartJS.defaults.plugins.legend.labels.padding = 16;
ChartJS.defaults.plugins.tooltip.backgroundColor = "#0b1324";
ChartJS.defaults.plugins.tooltip.padding = 10;
ChartJS.defaults.plugins.tooltip.cornerRadius = 8;
ChartJS.defaults.elements.bar.borderRadius = 6;
ChartJS.defaults.elements.bar.borderWidth = 0;

const Dashboard = () => {
    const dispatch = useDispatch();
    const { pathname } = useLocation();
    const { data: allBlocks } = useGetBlocksQuery();
    const { data: allMerchants } = useGetMerchantsQuery();
    const [showSideBar, setShowSideBar] = useState(false);

    // Blocks and merchants are shared by several pages through the Redux store.
    useEffect(() => {
        if (allBlocks?.data) dispatch(setBlocks(allBlocks.data));
    }, [allBlocks, dispatch]);

    useEffect(() => {
        if (allMerchants?.data) dispatch(setMerchants(allMerchants.data));
    }, [allMerchants, dispatch]);

    // Close the mobile drawer after navigating.
    useEffect(() => setShowSideBar(false), [pathname]);

    return (
        <div className="app-shell">
            <PageSideBar showSideBar={showSideBar} onClose={() => setShowSideBar(false)} />
            <div className="app-main">
                <PageNavBar onToggleSideBar={() => setShowSideBar((v) => !v)} />
                <main className="app-content">
                    <Outlet />
                </main>
            </div>
        </div>
    );
};

export default Dashboard;
