// Lets an owner place their restaurant on the map.
//
// This is not decoration. Scored dispatch ranks riders by road travel time to
// the restaurant, so a shop with no coordinates cannot be dispatched for at
// all: order creation copies this point onto the sub-order as its pickup, and
// a missing pickup leaves the ranking with no origin to measure from.
import { useEffect, useMemo, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { Button } from "@/components/ui/button";
import { FaLocationCrosshairs } from "react-icons/fa6";
import { FaStore } from "react-icons/fa";
import { toast } from "sonner";

// Addis Ababa, Meskel Square - a sane default for a pin nobody has moved yet.
const DEFAULT_CENTER = [9.0108, 38.7613];

const shopIcon = new L.DivIcon({
  className: "shop-pin-icon",
  html: `
    <div class="relative w-full h-full">
      <div class="absolute inset-0 bg-black/25 rounded-full blur-sm translate-y-1 scale-x-75"></div>
      <div class="absolute inset-0 flex items-center justify-center rounded-full"
           style="background:#E8613C;box-shadow:0 4px 14px rgba(232,97,60,.45)">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="#fff" aria-hidden="true">
          <path d="M4 4h16l-1 5a3 3 0 0 1-6 0 3 3 0 0 1-6 0L4 4Zm1 7.9A4.9 4.9 0 0 0 8 13a4.9 4.9 0 0 0 4-2 4.9 4.9 0 0 0 4 2 4.9 4.9 0 0 0 3-1.1V20H5v-8.1Z"/>
        </svg>
      </div>
    </div>`,
  iconSize: [38, 38],
  iconAnchor: [19, 38],
});

// A click anywhere on the map moves the pin.
const ClickToPlace = ({ onPick }) => {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
};

const Recenter = ({ center }) => {
  const map = useMap();
  useEffect(() => { if (center) map.setView(center, map.getZoom()); }, [center?.[0], center?.[1]]);
  return null;
};

const ShopLocationPicker = ({ latitude, longitude, onChange }) => {
  const [locating, setLocating] = useState(false);
  const hasPin = Number.isFinite(latitude) && Number.isFinite(longitude);
  const center = useMemo(
    () => (hasPin ? [latitude, longitude] : DEFAULT_CENTER),
    [hasPin, latitude, longitude]
  );

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      toast.error("This browser cannot report a location");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChange(pos.coords.latitude, pos.coords.longitude);
        setLocating(false);
        toast.success("Pin moved to your current location");
      },
      () => {
        setLocating(false);
        toast.error("Could not read your location. Tap the map to place the pin instead.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-sm text-gray-500">
          Tap the map to drop the pin on your restaurant, or drag it.
        </p>
        <Button
          type="button"
          variant="outline"
          className="h-9 rounded-lg font-semibold"
          onClick={useMyLocation}
          disabled={locating}
        >
          <FaLocationCrosshairs className="mr-2" />
          {locating ? "Locating…" : "Use my location"}
        </Button>
      </div>

      <div className="h-72 w-full overflow-hidden rounded-2xl border border-gray-200">
        <MapContainer
          className="h-full w-full z-0"
          center={center}
          zoom={hasPin ? 16 : 13}
          scrollWheelZoom
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <ClickToPlace onPick={onChange} />
          <Recenter center={hasPin ? center : null} />
          {hasPin && (
            <Marker
              position={center}
              icon={shopIcon}
              draggable
              eventHandlers={{
                dragend: (e) => {
                  const { lat, lng } = e.target.getLatLng();
                  onChange(lat, lng);
                },
              }}
            />
          )}
        </MapContainer>
      </div>

      <div className="flex items-center gap-2 text-sm">
        <FaStore className="text-gray-400" />
        {hasPin ? (
          <span className="font-medium text-gray-700">
            Pickup point set — {latitude.toFixed(5)}, {longitude.toFixed(5)}
          </span>
        ) : (
          <span className="font-medium text-amber-600">
            No pin yet. Riders cannot be dispatched to a restaurant without one.
          </span>
        )}
      </div>
    </div>
  );
};

export default ShopLocationPicker;
