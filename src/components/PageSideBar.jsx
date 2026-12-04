import { useMemo, useState } from "react";
import { NavLink } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import sideData from "../data/sideData";
import { logOut, selectCurrentUser } from "../features/auth/authSlice";

const PageSideBar = ({ showSideBar, onClose }) => {
    const dispatch = useDispatch();
    const user = useSelector(selectCurrentUser);
    const [query, setQuery] = useState("");

    const sections = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return sideData;
        return sideData
            .map((s) => ({ ...s, items: s.items.filter((i) => i.name.toLowerCase().includes(q)) }))
            .filter((s) => s.items.length);
    }, [query]);

    const email = user?.email || "Administrator";
    const initial = email.charAt(0).toUpperCase();

    return (
        <>
            <div
                className={"app-sidebar-backdrop" + (showSideBar ? " is-open" : "")}
                onClick={onClose}
                aria-hidden="true"
            />
            <aside className={"app-sidebar" + (showSideBar ? " is-open" : "")}>
                <div className="app-sidebar__brand">
                    <span className="app-sidebar__logo"><i className="fas fa-bolt" /></span>
                    <span className="app-sidebar__name">
                        Owatts <span>IoT Admin</span>
                    </span>
                </div>

                <div className="app-sidebar__search">
                    <i className="fas fa-search" />
                    <input
                        type="search"
                        placeholder="Search menu"
                        aria-label="Search menu"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                    />
                </div>

                <nav className="app-sidebar__nav">
                    {sections.map((section) => (
                        <div className="app-sidebar__section" key={section.section}>
                            <div className="app-sidebar__section-title">{section.section}</div>
                            {section.items.map((item) => (
                                <NavLink
                                    key={item.path}
                                    to={item.path}
                                    end={item.end}
                                    onClick={onClose}
                                    className={({ isActive }) =>
                                        "app-sidebar__link" + (isActive ? " is-active" : "")
                                    }
                                >
                                    <i className={item.icon} />
                                    <span>{item.name}</span>
                                </NavLink>
                            ))}
                        </div>
                    ))}
                    {!sections.length && <div className="app-sidebar__empty">No matching pages</div>}
                </nav>

                <div className="app-sidebar__user">
                    <span className="app-avatar">{initial}</span>
                    <div className="app-sidebar__user-info">
                        <div className="app-sidebar__user-name" title={email}>{email}</div>
                        <div className="app-sidebar__user-role">Administrator</div>
                    </div>
                    <button
                        type="button"
                        className="app-icon-btn app-icon-btn--dark"
                        title="Sign out"
                        aria-label="Sign out"
                        onClick={() => dispatch(logOut())}
                    >
                        <i className="fas fa-sign-out-alt" />
                    </button>
                </div>
            </aside>
        </>
    );
};

export default PageSideBar;
