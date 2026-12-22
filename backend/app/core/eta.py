"""Haversine distance calculation and delivery ETA estimation.

Formula required by contract:
    delivery_eta = prep_minutes + distance_based_travel_minutes
"""

from __future__ import annotations

import math

CITY_CENTROIDS: dict[str, tuple[float, float]] = {
    "bengaluru": (12.9716, 77.5946),
    "mumbai": (19.0760, 72.8777),
    "delhi": (28.6139, 77.2090),
    "hyderabad": (17.3850, 78.4867),
    "chennai": (13.0827, 80.2707),
    "pune": (18.5204, 73.8567),
}


def city_coordinates(city: str) -> tuple[float, float]:
    return CITY_CENTROIDS.get((city or "").strip().lower(), CITY_CENTROIDS["bengaluru"])


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    earth_radius_km = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(earth_radius_km * c, 2)


def travel_minutes(distance_km: float) -> int:
    # Urban pickup/dispatch buffer (5 min) + average traffic pace (~3.2 min/km)
    return max(5, math.ceil(5.0 + max(0.0, distance_km) * 3.2))


def estimate_eta(
    *,
    prep_minutes: int,
    user_lat: float,
    user_lng: float,
    restaurant_lat: float,
    restaurant_lng: float,
) -> tuple[float, int, int]:
    """Return (distance_km, travel_min, total_eta_min)."""
    dist = haversine_km(user_lat, user_lng, restaurant_lat, restaurant_lng)
    t_min = travel_minutes(dist)
    total = int(prep_minutes) + t_min
    return dist, t_min, total

