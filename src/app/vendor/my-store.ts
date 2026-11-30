import { cache } from "react";
import { loadMyStore } from "@/lib/vendor-orders";

// get_my_vendor() once per request: the layout and the page share the result
// (requireRole() is cached too, so both pass the same Supabase client).
export const getMyStore = cache(loadMyStore);
