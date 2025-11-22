
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { MapPin, AlertCircle, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Property } from "@shared/schema";

interface GeocodedProperty extends Property {
  lat?: number;
  lon?: number;
  geocode_error?: string;
}

export default function MapPage() {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const [isMapReady, setIsMapReady] = useState(false);
  const [geocodedProperties, setGeocodedProperties] = useState<GeocodedProperty[]>([]);
  const [searchTerm, setSearchTerm] = useState("");

  const { data: properties, isLoading, error } = useQuery<Property[]>({
    queryKey: ["/api/properties"],
  });

  useEffect(() => {
    const loadLeaflet = async () => {
      if (typeof window === "undefined") return;

      // Check if Leaflet is already loaded
      if ((window as any).L && (window as any).L.markerClusterGroup) {
        setIsMapReady(true);
        return;
      }

      // Check if we already added the link/script tags
      const existingLink = document.querySelector('link[href*="leaflet"]');
      const existingScript = document.querySelector('script[src*="leaflet"]');
      const clusterLink = document.querySelector('link[href*="markercluster"]');
      const clusterScript = document.querySelector('script[src*="markercluster"]');
      
      if (existingLink && existingScript && clusterLink && clusterScript) {
        // Wait for scripts to load
        const checkLeaflet = setInterval(() => {
          if ((window as any).L && (window as any).L.markerClusterGroup) {
            setIsMapReady(true);
            clearInterval(checkLeaflet);
          }
        }, 100);
        return;
      }

      // Load Leaflet CSS
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      link.integrity = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
      link.crossOrigin = "";
      document.head.appendChild(link);

      // Load MarkerCluster CSS
      const clusterCssLink = document.createElement("link");
      clusterCssLink.rel = "stylesheet";
      clusterCssLink.href = "https://unpkg.com/leaflet.markercluster@1.5.1/dist/MarkerCluster.css";
      clusterCssLink.crossOrigin = "";
      document.head.appendChild(clusterCssLink);

      const clusterDefaultCssLink = document.createElement("link");
      clusterDefaultCssLink.rel = "stylesheet";
      clusterDefaultCssLink.href = "https://unpkg.com/leaflet.markercluster@1.5.1/dist/MarkerCluster.Default.css";
      clusterDefaultCssLink.crossOrigin = "";
      document.head.appendChild(clusterDefaultCssLink);

      // Load Leaflet JS
      const script = document.createElement("script");
      script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      script.integrity = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";
      script.crossOrigin = "";
      
      script.onload = () => {
        // Load MarkerCluster JS after Leaflet
        const clusterScript = document.createElement("script");
        clusterScript.src = "https://unpkg.com/leaflet.markercluster@1.5.1/dist/leaflet.markercluster.js";
        clusterScript.crossOrigin = "";
        clusterScript.onload = () => {
          setIsMapReady(true);
        };
        document.head.appendChild(clusterScript);
      };

      document.head.appendChild(script);
    };

    loadLeaflet();
  }, []);

  useEffect(() => {
    const geocodeProperties = async () => {
      if (!properties || properties.length === 0) return;

      const geocoded: GeocodedProperty[] = [];
      
      for (const property of properties) {
        try {
          const response = await fetch(`/api/geocode?address=${encodeURIComponent(property.address)}`);
          
          if (response.ok) {
            const data = await response.json();
            geocoded.push({
              ...property,
              lat: data.lat,
              lon: data.lon,
            });
          } else {
            geocoded.push({
              ...property,
              geocode_error: "Не удалось определить координаты",
            });
          }
        } catch (error) {
          geocoded.push({
            ...property,
            geocode_error: "Ошибка геокодирования",
          });
        }
      }

      setGeocodedProperties(geocoded);
    };

    if (properties && properties.length > 0) {
      geocodeProperties();
    }
  }, [properties]);

  useEffect(() => {
    if (!isMapReady || !mapRef.current) return;
    if (geocodedProperties.length === 0) return;

    const L = (window as any).L;
    if (!L) return;

    // Clean up existing map instance
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }

    // Filter properties based on search term
    let filteredProperties = geocodedProperties;
    if (searchTerm.trim()) {
      const lowerSearchTerm = searchTerm.toLowerCase();
      filteredProperties = geocodedProperties.filter(p =>
        p.address.toLowerCase().includes(lowerSearchTerm) ||
        p.tenant.toLowerCase().includes(lowerSearchTerm)
      );
    }

    const validProperties = filteredProperties.filter(p => p.lat && p.lon);
    if (validProperties.length === 0) return;

    const centerLat = validProperties.reduce((sum, p) => sum + (p.lat || 0), 0) / validProperties.length;
    const centerLon = validProperties.reduce((sum, p) => sum + (p.lon || 0), 0) / validProperties.length;

    const map = L.map(mapRef.current, {
      attributionControl: false
    }).setView([centerLat, centerLon], 12);
    mapInstanceRef.current = map;

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '',
      maxZoom: 19,
    }).addTo(map);

    // Create marker cluster group
    const markerClusterGroup = L.markerClusterGroup({
      maxClusterRadius: 80,
      disableClusteringAtZoom: 16,
      iconCreateFunction: function(cluster: any) {
        const count = cluster.getChildCount();
        let size, color;
        if (count < 5) {
          size = 'small';
          color = '#3b82f6';
        } else if (count < 15) {
          size = 'medium';
          color = '#0ea5e9';
        } else {
          size = 'large';
          color = '#0284c7';
        }
        return new (L as any).DivIcon({
          html: `<div style="background-color: ${color}; border-radius: 50%; width: 40px; height: 40px; display: flex; align-items: center; justify-content: center; color: white; font-weight: bold; font-size: 14px; box-shadow: 0 2px 8px rgba(0,0,0,0.2);">${count}</div>`,
          className: 'marker-cluster',
          iconSize: [40, 40]
        });
      }
    });

    const defaultIcon = L.icon({
      iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
      iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
      shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      popupAnchor: [1, -34],
      shadowSize: [41, 41]
    });

    validProperties.forEach((property) => {
      const marker = L.marker([property.lat!, property.lon!], { icon: defaultIcon });
      
      const paymentStatusText = 
        property.paymentStatus === "paid" ? "Оплачено" :
        property.paymentStatus === "overdue" ? `Просрочка (${property.daysOverdue}д)` :
        "Ожидает оплаты";
      
      const rentAmountFormatted = new Intl.NumberFormat("ru-RU", {
        style: "currency",
        currency: "RUB",
        maximumFractionDigits: 0,
      }).format(property.rentAmount);

      const formatDate = (dateStr?: string) => {
        if (!dateStr) return "";
        try {
          return new Date(dateStr).toLocaleDateString("ru-RU");
        } catch {
          return dateStr;
        }
      };

      let popupContent = `
        <div style="min-width: 280px; font-size: 12px;">
          <div style="margin-bottom: 8px; padding-bottom: 8px; border-bottom: 1px solid #ddd;">
            <strong style="font-size: 14px;">${property.address}</strong>
          </div>
          <div style="margin-bottom: 4px;"><strong>Арендатор:</strong> ${property.tenant}</div>
          <div style="margin-bottom: 4px;"><strong>Сумма:</strong> ${rentAmountFormatted}</div>
          <div style="margin-bottom: 4px;"><strong>Статус:</strong> ${paymentStatusText}</div>
      `;

      if (property.contractDate) {
        popupContent += `<div style="margin-bottom: 4px;"><strong>Дата договора:</strong> ${formatDate(property.contractDate)}</div>`;
      }

      if (property.paymentDueDate) {
        popupContent += `<div style="margin-bottom: 4px;"><strong>Срок оплаты:</strong> ${formatDate(property.paymentDueDate)}</div>`;
      }

      if (property.lastPaymentDate) {
        popupContent += `<div style="margin-bottom: 4px;"><strong>Последняя оплата:</strong> ${formatDate(property.lastPaymentDate)}</div>`;
      }

      // Display custom fields
      if (property.customFields && Object.keys(property.customFields).length > 0) {
        popupContent += `<div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid #ddd;">`;
        for (const [key, value] of Object.entries(property.customFields)) {
          if (value !== null && value !== undefined && value !== "") {
            const displayKey = key.startsWith("custom_") ? key.substring(7) : key;
            popupContent += `<div style="margin-bottom: 4px;"><strong>${displayKey}:</strong> ${value}</div>`;
          }
        }
        popupContent += `</div>`;
      }

      if (property.notes) {
        popupContent += `<div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid #ddd;"><strong>Примечания:</strong> ${property.notes}</div>`;
      }

      popupContent += `</div>`;
      
      marker.bindPopup(popupContent);
      markerClusterGroup.addLayer(marker);
    });

    map.addLayer(markerClusterGroup);

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [isMapReady, geocodedProperties, searchTerm]);

  // Show loading while properties are being fetched or geocoded
  const isLoadingData = isLoading || (properties && properties.length > 0 && geocodedProperties.length === 0);
  
  if (isLoadingData) {
    return (
      <div className="container mx-auto p-6 space-y-6" data-testid="map-loading">
        <div className="space-y-2">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-4 w-96" />
        </div>
        <Card>
          <CardContent className="p-0">
            <div className="h-[600px] w-full flex items-center justify-center bg-muted/20 rounded-md">
              <div className="text-center space-y-3">
                <MapPin className="h-12 w-12 text-muted-foreground mx-auto animate-pulse-subtle" />
                <p className="text-muted-foreground">Загрузка карты объектов...</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error) {
    const errorMessage = error instanceof Error ? error.message : "Ошибка загрузки данных";
    const isConfigError = errorMessage.includes("Таблица не выбрана") || errorMessage.includes("Настройте");

    return (
      <div className="container mx-auto p-6" data-testid="map-error">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5" />
              Ошибка
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Alert>
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
            {isConfigError && (
              <p className="text-sm text-muted-foreground mt-4">
                Перейдите на главную страницу и настройте подключение к Google Sheets
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  const validCount = geocodedProperties.filter(p => p.lat && p.lon).length;
  const failedCount = geocodedProperties.filter(p => p.geocode_error).length;

  // Filter count for display
  const filteredCount = searchTerm.trim() 
    ? geocodedProperties.filter(p => 
        p.address.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.tenant.toLowerCase().includes(searchTerm.toLowerCase())
      ).filter(p => p.lat && p.lon).length
    : validCount;

  return (
    <div className="container mx-auto p-6 space-y-6" data-testid="map-page">
      <div>
        <h1 className="text-3xl font-bold mb-2 flex items-center gap-2">
          <MapPin className="h-8 w-8" />
          Карта объектов
        </h1>
        <p className="text-muted-foreground">
          {properties && properties.length > 0
            ? searchTerm.trim()
              ? `Найдено ${filteredCount} из ${validCount} объектов`
              : `Отображено ${validCount} из ${properties.length} объектов`
            : "Нет объектов для отображения"}
          {failedCount > 0 && ` (${failedCount} не удалось определить)`}
        </p>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <Input
          placeholder="Поиск по адресу или арендатору..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="pl-10 pr-10"
          data-testid="input-map-search"
        />
        {searchTerm && (
          <Button
            variant="ghost"
            size="icon"
            className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8"
            onClick={() => setSearchTerm("")}
            data-testid="button-clear-map-search"
          >
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      {!properties || properties.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Нет данных</CardTitle>
            <CardDescription>
              Добавьте объекты недвижимости в вашу таблицу Google Sheets
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div
              ref={mapRef}
              style={{ height: "600px", width: "100%" }}
              data-testid="map-container"
            />
          </CardContent>
        </Card>
      )}

      {failedCount > 0 && (
        <Alert data-testid="map-geocode-errors">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            Не удалось определить координаты для некоторых адресов. 
            Проверьте правильность написания адресов в таблице.
            <ul className="mt-2 list-disc list-inside">
              {geocodedProperties
                .filter(p => p.geocode_error)
                .map((p, idx) => (
                  <li key={idx} className="text-sm">
                    {p.address}
                  </li>
                ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
