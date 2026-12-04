import { apiSlice } from "../../../../app/apiSlice";







const blockApiSlice = apiSlice.injectEndpoints({
     endpoints: (builder)=>({
        createBlock: builder.mutation({
            query: (credentials)=>({
                url: '/admin/block/store',
                method: 'POST',
                body: {...credentials}
            })
        }),
        editBlock: builder.mutation({
            query: (credentials)=>({
                url: '/admin/block/update',
                method: 'PUT',
                body: {...credentials}
            })
        }),
        deleteBlock: builder.mutation({
            query: (credentials)=>({
                url: '/admin/block/delete',
                method: 'DELETE',
                body: {...credentials}
            })
        }),
        // Every block, each with device_count (devices in the block). Optional merchant_id filter.
        getBlocks: builder.query({
            query: (credentials)=>({
                url: credentials?.merchant_id
                    ? `/admin/block/read?merchant_id=${encodeURIComponent(credentials.merchant_id)}`
                    : '/admin/block/read',
                method: 'GET'
            })
        }),
        // Delete many blocks: { ids: [12, 15] } -> data: { deleted, skipped, not_found }.
        // Only empty blocks are deleted; blocks that still have devices come back in skipped.
        // POST rather than DELETE, because some proxies drop the body of a DELETE.
        bulkDeleteBlocks: builder.mutation({
            query: ({ ids })=>({
                url: '/admin/block/bulk_delete',
                method: 'POST',
                body: { ids }
            })
        }),
        getBlock: builder.query({
            query: (credentials)=>({
                url: `/admin/block/detail?reference=${credentials.reference}`,
                method: 'GET'
            })
        }),
        searchBlock: builder.query({
            query: (credentials)=>({
                url: `/admin/block/search?reference=${credentials.reference}`,
                method: 'GET'
            })
        }),

        blockDevices: builder.query({
            query: (credentials)=>({
                url: `/admin/block/devices?reference=${credentials.reference}`,
                method: 'GET'
            })
        })
     })
});

export const {
    useCreateBlockMutation,
    useEditBlockMutation,
    useDeleteBlockMutation,
    useBulkDeleteBlocksMutation,
    useGetBlocksQuery,
    useGetBlockQuery,
    useSearchBlockQuery,
    useBlockDevicesQuery
} = blockApiSlice;