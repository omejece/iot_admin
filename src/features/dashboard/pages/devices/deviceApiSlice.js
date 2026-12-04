import { apiSlice } from "../../../../app/apiSlice";







const deviceApiSlice = apiSlice.injectEndpoints({
     endpoints: (builder)=>({
        createDevice: builder.mutation({
            query: (credentials)=>({
                url: '/admin/device/store',
                method: 'POST',
                body: {...credentials}
            })
        }),
        editDevice: builder.mutation({
            query: (credentials)=>({
                url: '/admin/device/update',
                method: 'PUT',
                body: {...credentials}
            })
        }),
        deleteDevice: builder.mutation({
            query: (credentials)=>({
                url: '/admin/device/delete',
                method: 'DELETE',
                body: {...credentials}
            })
        }),
        getDevices: builder.query({
            query: (credentials)=>({
                url: '/admin/device/read',
                method: 'GET'
            })
        }),
        // One page of devices. With `q` it uses /device/search (IMEI contains q),
        // otherwise /device/read. Filters: merchant_id, block_id, device_type.
        // Response: { data: [...], pagination: { page, limit, total, total_pages, has_next, has_prev } }
        getDevicePage: builder.query({
            query: ({ q = '', page = 1, limit = 20, merchant_id, block_id, device_type } = {})=>{
                const params = new URLSearchParams({ page: String(page), limit: String(limit) });
                const filters = { merchant_id, block_id, device_type };
                Object.entries(filters).forEach(([key, value])=>{
                    if (value !== undefined && value !== null && String(value).trim() !== '') {
                        params.set(key, String(value).trim());
                    }
                });
                let path = '/admin/device/read';
                if (q && q.trim()) {
                    path = '/admin/device/search';
                    params.set('q', q.trim());
                }
                return { url: `${path}?${params.toString()}`, method: 'GET' };
            }
        }),
        getDevice: builder.query({
            query: (credentials)=>({
                url: `/admin/device/detail?imei=${credentials.imei}`,
                method: 'GET'
            })
        }),
        searchDevice: builder.query({
            query: (credentials)=>({
                url: `/admin/device/search?imei=${credentials.imei}`,
                method: 'GET'
            })
        }),
        // Enable / disable a meter (admin state, data.disabled). Not the same as supply On/Off.
        // These endpoints answer 401 "Not authorized" for an unknown IMEI, so a 401 here
        // must not be treated as an expired session (only 403 is).
        enableDevice: builder.mutation({
            query: ({ imei })=>({
                url: '/admin/device/enable',
                method: 'PUT',
                body: { imei }
            }),
            extraOptions: { noReauthOn401: true }
        }),
        disableDevice: builder.mutation({
            query: ({ imei })=>({
                url: '/admin/device/disable',
                method: 'PUT',
                body: { imei }
            }),
            extraOptions: { noReauthOn401: true }
        }),
        // Move meters to another block (same merchant only). imeis: "a,b,c" or a list, up to 500.
        // Optional from_block_reference only moves meters currently in that block.
        // Response data: { target_block, moved: [{imei, from_block_id, to_block_id}],
        //                  skipped: [{imei, reason}], not_found: [imei] }
        moveDevicesToBlock: builder.mutation({
            query: ({ imeis, block_reference, from_block_reference })=>({
                url: '/admin/device/move_block',
                method: 'PUT',
                body: {
                    imeis,
                    block_reference,
                    ...(from_block_reference ? { from_block_reference } : {})
                }
            })
        }),
        // Alarms for all devices between two dates (YYYY-MM-DD); filter by imei on the client.
        getAlarms: builder.query({
            query: ({ from, to })=>({
                url: `/admin/alarm/read?from=${from}&to=${to}`,
                method: 'GET'
            })
        })
     })
});

export const {
    useCreateDeviceMutation,
    useEditDeviceMutation,
    useDeleteDeviceMutation,
    useGetDevicesQuery,
    useGetDevicePageQuery,
    useGetDeviceQuery,
    useLazyGetDeviceQuery,
    useSearchDeviceQuery,
    useEnableDeviceMutation,
    useDisableDeviceMutation,
    useMoveDevicesToBlockMutation,
    useGetAlarmsQuery
} = deviceApiSlice;