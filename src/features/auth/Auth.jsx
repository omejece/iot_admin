import './auth.css';
import { useState } from 'react';
import { jwtDecode } from 'jwt-decode';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { useLoginMutation } from './authApiSlice';
import { setCredentials } from './authSlice';

const Auth = () => {
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const [loginStatus, setLoginStatus] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);

    const [login, { isLoading }] = useLoginMutation();

    const handleLogin = async (e) => {
        e.preventDefault();
        try {
            setLoginStatus("");
            const result = await login({ email, password }).unwrap();
            const user = jwtDecode(result.data.token);
            dispatch(setCredentials({ token: result.data.token, refresh: result.data.token, user: user }));
            navigate('/dashboard');
        }
        catch (err) {
            setLoginStatus(err?.data?.detail || err?.data?.message || 'Invalid email or password.');
        }
    };

    return (
        <div className="auth">
            <section className="auth__hero" aria-hidden="true">
                <div className="auth__brand">
                    <span className="auth__logo"><i className="fas fa-bolt" /></span>
                    <span>Owatts <b>IoT Admin</b></span>
                </div>

                <div className="auth__pitch">
                    <h2>Every meter, block and merchant in one place.</h2>
                    <p>Monitor device status, track energy consumption across blocks and manage your IoT network in real time.</p>

                    <ul className="auth__features">
                        <li><i className="fas fa-microchip" /> Device fleet management</li>
                        <li><i className="fas fa-chart-line" /> Live consumption analytics</li>
                        <li><i className="fas fa-building" /> Block and merchant oversight</li>
                    </ul>
                </div>

                <div className="auth__foot">© {new Date().getFullYear()} Owatts</div>
            </section>

            <section className="auth__panel">
                <form className="auth__form" onSubmit={handleLogin} noValidate>
                    <div className="auth__brand auth__brand--mobile">
                        <span className="auth__logo"><i className="fas fa-bolt" /></span>
                        <span>Owatts <b>IoT Admin</b></span>
                    </div>

                    <h1>Sign in</h1>
                    <p className="auth__subtitle">Use your administrator account to continue.</p>

                    {loginStatus && (
                        <div className="auth__alert" role="alert">
                            <i className="fas fa-exclamation-circle" /> {loginStatus}
                        </div>
                    )}

                    <label className="auth__field">
                        <span>Email</span>
                        <div className="auth__input">
                            <i className="far fa-envelope" />
                            <input
                                type="email"
                                autoComplete="username"
                                placeholder="you@company.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                                autoFocus
                            />
                        </div>
                    </label>

                    <label className="auth__field">
                        <span>Password</span>
                        <div className="auth__input">
                            <i className="fas fa-lock" />
                            <input
                                type={showPassword ? 'text' : 'password'}
                                autoComplete="current-password"
                                placeholder="Enter your password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                            />
                            <button
                                type="button"
                                className="auth__toggle"
                                onClick={() => setShowPassword((v) => !v)}
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                            >
                                <i className={showPassword ? 'far fa-eye-slash' : 'far fa-eye'} />
                            </button>
                        </div>
                    </label>

                    <button
                        type="submit"
                        className="auth__submit"
                        disabled={isLoading || !email || !password}
                    >
                        {isLoading ? <><span className="auth__spinner" /> Signing in…</> : 'Sign in'}
                    </button>
                </form>
            </section>
        </div>
    );
};

export default Auth;
