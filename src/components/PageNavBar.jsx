import { useLocation } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { Dropdown } from "react-bootstrap";
import { allSideItems } from "../data/sideData";
import { logOut, selectCurrentUser } from "../features/auth/authSlice";
import { useTheme } from "../app/theme";

const detailTitles = [
    ["/dashboard/device_detail", "Device details"],
    ["/dashboard/device_store_detail", "Device store item"],
    ["/dashboard/merchant_detail", "Merchant details"],
    ["/dashboard/block_detail", "Block details"],
];

const getPageTitle = (pathname) => {
    const path = pathname.replace(/\/+$/, "") || "/dashboard";
    const detail = detailTitles.find(([prefix]) => path.startsWith(prefix));
    if (detail) return detail[1];
    const item = allSideItems.find((i) => i.path === path);
    return item ? item.name : "Dashboard";
};

const PageNavBar = ({ onToggleSideBar }) => {
    const dispatch = useDispatch();
    const { pathname } = useLocation();
    const user = useSelector(selectCurrentUser);
    const email = user?.email || "Administrator";
    const { theme, toggleTheme } = useTheme();
    const isDark = theme === "dark";

    return (
        <header className="app-topbar">
            <button
                type="button"
                className="app-icon-btn app-topbar__menu"
                aria-label="Open menu"
                onClick={onToggleSideBar}
            >
                <i className="fas fa-bars" />
            </button>

            <div className="app-topbar__title">
                <span className="app-topbar__crumb">Owatts IoT</span>
                <h1>{getPageTitle(pathname)}</h1>
            </div>

            <div className="app-topbar__actions">
                <button
                    type="button"
                    className="app-theme-toggle"
                    onClick={toggleTheme}
                    aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
                    title={isDark ? "Switch to light theme" : "Switch to dark theme"}
                >
                    <span className={"app-theme-toggle__opt" + (!isDark ? " is-active" : "")}>
                        <i className="fas fa-sun" />
                    </span>
                    <span className={"app-theme-toggle__opt" + (isDark ? " is-active" : "")}>
                        <i className="fas fa-moon" />
                    </span>
                </button>
                <Dropdown align="end">
                    <Dropdown.Toggle as="button" className="app-user-btn" id="user-menu">
                        <span className="app-avatar app-avatar--sm">{email.charAt(0).toUpperCase()}</span>
                        <span className="app-user-btn__email">{email}</span>
                        <i className="fas fa-chevron-down" />
                    </Dropdown.Toggle>
                    <Dropdown.Menu>
                        <Dropdown.Header>{email}</Dropdown.Header>
                        <Dropdown.Divider />
                        <Dropdown.Item as="button" onClick={() => dispatch(logOut())}>
                            <i className="fas fa-sign-out-alt mr-2" /> Sign out
                        </Dropdown.Item>
                    </Dropdown.Menu>
                </Dropdown>
            </div>
        </header>
    );
};

export default PageNavBar;
