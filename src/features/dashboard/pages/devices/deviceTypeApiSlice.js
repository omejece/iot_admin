// Device type endpoints live in device_type/deviceTypeApiSlice.js.
// Re-exported here so existing imports keep working without registering the endpoints twice.
export {
    useGetDeviceTypesQuery,
    useCreateDeviceTypeMutation
} from "../device_type/deviceTypeApiSlice";
