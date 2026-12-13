import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { setCurrentAddress, setCurrentCity, setCurrentState } from "../redux/userSlice";
import { setAddress, setLocation } from "../redux/mapSlice";
import cityApi from "../api/cityApi";

// Reverse geocoding is an external provider behind an optional key (ADR-006).
// With no key, or when the lookup fails, we fall back to a configured default
// rather than leaving the app with no city — which would show an empty
// storefront and look like a backend failure.
const DEFAULT_CITY = import.meta.env.VITE_DEFAULT_CITY || "Addis Ababa";
const DEFAULT_STATE = import.meta.env.VITE_DEFAULT_STATE || "Addis Ababa";
const DEFAULT_LAT = Number(import.meta.env.VITE_DEFAULT_LAT ?? 9.0108);
const DEFAULT_LON = Number(import.meta.env.VITE_DEFAULT_LON ?? 38.7613);

const useGetCity = () => {
  const dispatch = useDispatch();
  const { userData, currentCity } = useSelector((state) => state.user);

  useEffect(() => {
    if (currentCity) return;

    const applyDefaults = (lat = DEFAULT_LAT, lon = DEFAULT_LON) => {
      dispatch(setLocation({ lat, lon }));
      dispatch(setCurrentCity(DEFAULT_CITY));
      dispatch(setCurrentState(DEFAULT_STATE));
      dispatch(setCurrentAddress(DEFAULT_CITY));
      dispatch(setAddress(DEFAULT_CITY));
    };

    if (!navigator.geolocation) return applyDefaults();

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;

        // Keep the real coordinates either way: delivery and rider matching
        // need them, and they do not depend on the geocoder.
        dispatch(setLocation({ lat: latitude, lon: longitude }));

        if (!import.meta.env.VITE_GEOAPIKEY) {
          return applyDefaults(latitude, longitude);
        }

        try {
          const data = await cityApi.getReverseGeocoding(latitude, longitude);
          const place = data?.results?.[0];
          if (!place?.city) return applyDefaults(latitude, longitude);

          dispatch(setCurrentCity(place.city));
          dispatch(setCurrentState(place.state));
          dispatch(setCurrentAddress(place.formatted || place.address_line2));
          dispatch(setAddress(place.formatted || place.address_line2));
        } catch {
          applyDefaults(latitude, longitude);
        }
      },
      () => applyDefaults()
    );
  }, [userData, currentCity]);
};

export default useGetCity;
