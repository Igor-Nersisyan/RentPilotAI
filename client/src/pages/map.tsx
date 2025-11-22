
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

const STATUS_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  paid: { bg: "#10b981", text: "#ffffff", border: "#059669" },
  pending: { bg: "#f59e0b", text: "#ffffff", border: "#d97706" },
  overdue: { bg: "#ef4444", text: "#ffffff", border: "#dc2626" },
};

const STATUS_LABELS: Record<string, string> = {
  paid: "Оплачено",
  pending: "Ожидает оплаты",
  overdue: "Просрочка",
};

export default function MapPage() {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const [isMapReady, setIsMapReady] = useState(false);
  const [geocodedProperties, setGeocodedProperties] = useState<GeocodedProperty[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedStatuses, setSelectedStatuses] = useState<Set<string>>(
    new Set(["paid", "pending", "overdue"])
  );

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

    // Filter properties based on search term and selected statuses
    let filteredProperties = geocodedProperties;
    if (searchTerm.trim()) {
      const lowerSearchTerm = searchTerm.toLowerCase();
      filteredProperties = filteredProperties.filter(p =>
        p.address.toLowerCase().includes(lowerSearchTerm) ||
        p.tenant.toLowerCase().includes(lowerSearchTerm)
      );
    }
    
    filteredProperties = filteredProperties.filter(p => 
      selectedStatuses.has(p.paymentStatus || "pending")
    );

    const validProperties = filteredProperties.filter(p => p.lat && p.lon);
    if (validProperties.length === 0 && filteredProperties.length === 0) return;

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

    // Create marker cluster group with status-based colors
    const markerClusterGroup = L.markerClusterGroup({
      maxClusterRadius: 80,
      disableClusteringAtZoom: 16,
      iconCreateFunction: function(cluster: any) {
        const children = cluster.getAllChildMarkers();
        const statusCount = { paid: 0, pending: 0, overdue: 0 };
        
        children.forEach((marker: any) => {
          const status = marker.options.status || "pending";
          statusCount[status as keyof typeof statusCount]++;
        });

        // Determine cluster color based on dominant status
        let dominantStatus = "pending";
        if (statusCount.paid > statusCount.pending && statusCount.paid > statusCount.overdue) {
          dominantStatus = "paid";
        } else if (statusCount.overdue > statusCount.pending && statusCount.overdue > statusCount.paid) {
          dominantStatus = "overdue";
        }

        const color = STATUS_COLORS[dominantStatus].bg;
        const count = cluster.getChildCount();
        
        return new (L as any).DivIcon({
          html: `<div style="background-color: ${color}; border-radius: 50%; width: 40px; height: 40px; display: flex; align-items: center; justify-content: center; color: white; font-weight: bold; font-size: 14px; box-shadow: 0 2px 8px rgba(0,0,0,0.2);">${count}</div>`,
          className: 'marker-cluster',
          iconSize: [40, 40]
        });
      }
    });

    // Helper function to create colored marker icons
    const createMarkerIcon = (status: string) => {
      const colors = STATUS_COLORS[status] || STATUS_COLORS.pending;
      return new (L as any).DivIcon({
        html: `
          <div style="
            background-color: ${colors.bg};
            border: 3px solid ${colors.border};
            border-radius: 50%;
            width: 30px;
            height: 30px;
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 2px 8px rgba(0,0,0,0.3);
          ">
            <div style="width: 18px; height: 18px; background-color: ${colors.bg}; border-radius: 50%;"></div>
          </div>
        `,
        className: 'marker-status',
        iconSize: [36, 36],
        iconAnchor: [18, 36],
        popupAnchor: [0, -36]
      });
    };

    validProperties.forEach((property) => {
      const status = property.paymentStatus || "pending";
      const marker = L.marker([property.lat!, property.lon!], {
        icon: createMarkerIcon(status),
        status: status
      });
      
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

    // Add legend to map
    const legend = new (L as any).Control({ position: "bottomright" });
    legend.onAdd = function(map: any) {
      const div = L.DomUtil.create("div", "leaflet-control-layers leaflet-control");
      div.style.backgroundColor = "white";
      div.style.padding = "10px";
      div.style.borderRadius = "5px";
      div.style.boxShadow = "0 2px 4px rgba(0,0,0,0.1)";
      
      div.innerHTML = `
        <div style="font-weight: bold; margin-bottom: 8px; font-size: 13px;">Статусы оплаты</div>
        <div style="display: flex; flex-direction: column; gap: 6px; font-size: 12px;">
          <div style="display: flex; align-items: center; gap: 6px;">
            <div style="width: 16px; height: 16px; background-color: ${STATUS_COLORS.paid.bg}; border-radius: 50%;"></div>
            <span>${STATUS_LABELS.paid}</span>
          </div>
          <div style="display: flex; align-items: center; gap: 6px;">
            <div style="width: 16px; height: 16px; background-color: ${STATUS_COLORS.pending.bg}; border-radius: 50%;"></div>
            <span>${STATUS_LABELS.pending}</span>
          </div>
          <div style="display: flex; align-items: center; gap: 6px;">
            <div style="width: 16px; height: 16px; background-color: ${STATUS_COLORS.overdue.bg}; border-radius: 50%;"></div>
            <span>${STATUS_LABELS.overdue}</span>
          </div>
        </div>
      `;
      return div;
    };
    legend.addTo(map);

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [isMapReady, geocodedProperties, searchTerm, selectedStatuses]);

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

  // Calculate status statistics
  const statusStats = {
    paid: geocodedProperties.filter(p => p.paymentStatus === "paid" && p.lat && p.lon).length,
    pending: geocodedProperties.filter(p => p.paymentStatus === "pending" && p.lat && p.lon).length,
    overdue: geocodedProperties.filter(p => p.paymentStatus === "overdue" && p.lat && p.lon).length,
  };

  // Filter count for display
  const filteredCount = searchTerm.trim() 
    ? geocodedProperties.filter(p => 
        (p.address.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.tenant.toLowerCase().includes(searchTerm.toLowerCase())) &&
        selectedStatuses.has(p.paymentStatus || "pending")
      ).filter(p => p.lat && p.lon).length
    : Array.from(selectedStatuses).reduce((sum, status) => sum + statusStats[status as keyof typeof statusStats], 0);

  return (
    <div className="container mx-auto p-6 space-y-6" data-testid="map-page">
      <div>
        <h1 className="text-3xl font-bold mb-4 flex items-center gap-2">
          <MapPin className="h-8 w-8" />
          Карта объектов
        </h1>
        
        {/* Statistics Cards */}
        <div className="grid grid-cols-4 gap-3 mb-6">
          <Card className="p-4">
            <div className="text-sm text-muted-foreground mb-1">Всего объектов</div>
            <div className="text-2xl font-bold">{validCount}</div>
          </Card>
          <Card className="p-4 border-l-4" style={{ borderLeftColor: STATUS_COLORS.paid.bg }}>
            <div className="text-sm text-muted-foreground mb-1 flex items-center gap-2">
              <div style={{ width: 8, height: 8, backgroundColor: STATUS_COLORS.paid.bg, borderRadius: "50%" }}></div>
              {STATUS_LABELS.paid}
            </div>
            <div className="text-2xl font-bold">{statusStats.paid}</div>
          </Card>
          <Card className="p-4 border-l-4" style={{ borderLeftColor: STATUS_COLORS.pending.bg }}>
            <div className="text-sm text-muted-foreground mb-1 flex items-center gap-2">
              <div style={{ width: 8, height: 8, backgroundColor: STATUS_COLORS.pending.bg, borderRadius: "50%" }}></div>
              {STATUS_LABELS.pending}
            </div>
            <div className="text-2xl font-bold">{statusStats.pending}</div>
          </Card>
          <Card className="p-4 border-l-4" style={{ borderLeftColor: STATUS_COLORS.overdue.bg }}>
            <div className="text-sm text-muted-foreground mb-1 flex items-center gap-2">
              <div style={{ width: 8, height: 8, backgroundColor: STATUS_COLORS.overdue.bg, borderRadius: "50%" }}></div>
              {STATUS_LABELS.overdue}
            </div>
            <div className="text-2xl font-bold">{statusStats.overdue}</div>
          </Card>
        </div>

        {/* Filter Buttons */}
        <div className="flex items-center gap-3 mb-4">
          <span className="text-sm font-medium text-muted-foreground">Фильтр по статусу:</span>
          {(Object.entries(STATUS_LABELS) as Array<[string, string]>).map(([status, label]) => (
            <Button
              key={status}
              variant={selectedStatuses.has(status) ? "default" : "outline"}
              size="sm"
              onClick={() => {
                const newStatuses = new Set(selectedStatuses);
                if (newStatuses.has(status)) {
                  newStatuses.delete(status);
                } else {
                  newStatuses.add(status);
                }
                setSelectedStatuses(newStatuses);
              }}
              style={selectedStatuses.has(status) ? {
                backgroundColor: STATUS_COLORS[status].bg,
                borderColor: STATUS_COLORS[status].border,
              } : {}}
              data-testid={`button-filter-${status}`}
            >
              {label}
            </Button>
          ))}
        </div>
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
