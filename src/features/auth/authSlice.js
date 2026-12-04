
import { createSlice } from "@reduxjs/toolkit";
import { jwtDecode } from "jwt-decode";

// The stored access token, or null if there is none or it has expired.
// (Older builds stored the string "null" on sign-out, so treat that as no token too.)
export const getStoredToken = () => {
    const token = localStorage.getItem('token');
    if (!token || token === 'null' || token === 'undefined') return null;
    try {
        const { exp } = jwtDecode(token);
        if (exp && exp * 1000 <= Date.now()) return null;
    } catch {
        // Not a JWT we can read: let the server decide.
    }
    return token;
};

const clearStoredSession = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('refresh');
    localStorage.removeItem('user');
};

const authSlice = createSlice({
    name: 'auth',
    initialState: {user: null, accessToken: null,refresh:null, isLoggedIn: false},
    reducers:{
        setCredentials: (state,action)=>{
             const payload = action.payload;
             localStorage.setItem('user', JSON.stringify(payload.user));
             localStorage.setItem('token', payload.token);
             localStorage.setItem('refresh', payload.refresh);
             state.user = payload.user;
             state.accessToken = payload.token;
             state.refresh = payload.refresh;
             state.isLoggedIn = true;
        },
        refreshCredential:  (state,action)=>{
            state.user =  localStorage.getItem('user') ? JSON.parse(localStorage.getItem('user')) : null;
            state.accessToken =  getStoredToken();
            state.refresh =  localStorage.getItem('refresh');
            state.isLoggedIn =  getStoredToken() ? true : false;
        },
        logOut: (state,action)=>{
            state.accessToken = null;
            clearStoredSession();
            state.isLoggedIn = false;
            state.refresh = null;
            state.user = null;
            window.location.href = "/";
        }
    },
});

export const {setCredentials,logOut,refreshCredential} = authSlice.actions;
export default authSlice.reducer;
export const selectCurrentUser = (state)=> {
    try { return JSON.parse(localStorage.getItem('user') || 'null'); } catch { return null; }
};
export const selectCurrentAccessToken = (state)=> getStoredToken();

