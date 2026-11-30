"use client";

import { Icon } from "@/components/icons";
import { LocationTag, useCustomerLocation } from "./location-provider";

// "Your location" row on the Account page; opens the location sheet.
export function LocationRow() {
  const { location, ready, openSheet } = useCustomerLocation();
  return (
    <button
      type="button"
      onClick={openSheet}
      className="flex min-h-[52px] w-full items-center gap-3 px-1 text-left font-semibold"
    >
      <Icon name="pin" />
      <span className="whitespace-nowrap">Your location</span>
      <span className="ml-auto flex min-w-0 items-center gap-2 text-[#77847B]">
        {ready && (
          <>
            <span className="truncate text-sm">{location.label}</span>
            <LocationTag location={location} />
          </>
        )}
        <Icon name="chev" className="h-5 w-5" />
      </span>
    </button>
  );
}
