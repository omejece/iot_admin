import { apiSlice } from "../../../../app/apiSlice";

// SIM card lines (phone number by ICCID), uploaded from the network's Excel line list.
const simcardApiSlice = apiSlice.injectEndpoints({
    endpoints: (builder) => ({
        getSimcards: builder.query({
            query: ({ search = "", inUse = "", page = 1, limit = 50 } = {}) => {
                const p = new URLSearchParams({ page, limit });
                if (search) p.set("search", search);
                if (inUse) p.set("in_use", inUse);
                return { url: `/admin/simcard/read?${p.toString()}`, method: "GET" };
            },
        }),
        uploadSimcards: builder.mutation({
            // body: FormData with "file" (the .xlsx) and optionally "apply_to_devices"
            query: (formData) => ({ url: "/admin/simcard/upload", method: "POST", body: formData }),
        }),
        deleteSimcard: builder.mutation({
            query: (iccid) => ({ url: `/admin/simcard/delete?iccid=${encodeURIComponent(iccid)}`, method: "DELETE" }),
        }),
    }),
});

export const { useGetSimcardsQuery, useUploadSimcardsMutation, useDeleteSimcardMutation } = simcardApiSlice;
