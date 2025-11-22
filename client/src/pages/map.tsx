
import { useEffect, useRef, useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MapPin, AlertCircle, X } from "lucide-react";
import type { Property } from "@shared/schema";
import { PropertyDialog } from "@/components/property-dialog";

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
  const [searchText, setSearchText] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "paid" | "pending" | "overdue">("all");
  const [editingProperty, setEditingProperty] = useState<Property | null>(null);
  const [showEditDialog, setShowEditDialog] = useState(false);

  const { data: properties, isLoading, error } = useQuery<Property[]>({
    queryKey: ["/api/properties"],
  });

  // Filter and search properties
  const filteredProperties = useMemo(() => {
    if (!geocodedProperties) return [];
    
    return geocodedProperties.filter((property) => {
      const matchesSearch = searchText === "" || 
        property.address.toLowerCase().includes(searchText.toLowerCase()) ||
        property.tenant.toLowerCase().includes(searchText.toLowerCase());
      
      const matchesStatus = statusFilter === "all" || property.paymentStatus === statusFilter;
      
      return matchesSearch && matchesStatus;
    });
  }, [geocodedProperties, searchText, statusFilter]);

  // Calculate statistics for filtered properties
  const statistics = useMemo(() => {
    return {
      total: filteredProperties.length,
      paid: filteredProperties.filter(p => p.paymentStatus === "paid").length,
      pending: filteredProperties.filter(p => p.paymentStatus === "pending").length,
      overdue: filteredProperties.filter(p => p.paymentStatus === "overdue").length,
    };
  }, [filteredProperties]);

  // Get marker color based on payment status
  const getMarkerColor = (status: string): string => {
    switch (status) {
      case "paid":
        return "#22c55e"; // green
      case "overdue":
        return "#ef4444"; // red
      case "pending":
        return "#eab308"; // yellow
      default:
        return "#3b82f6"; // blue
    }
  };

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
    if (filteredProperties.length === 0) return;

    const L = (window as any).L;
    if (!L) return;

    // Clean up existing map instance
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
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

    // Create marker cluster group with color coding by status
    const markerClusterGroup = L.markerClusterGroup({
      maxClusterRadius: 80,
      disableClusteringAtZoom: 16,
      iconCreateFunction: function(cluster: any) {
        const count = cluster.getChildCount();
        const childMarkers = cluster.getAllChildMarkers();
        
        // Count statuses in cluster
        const statusCounts = {
          paid: 0,
          overdue: 0,
          pending: 0,
        };
        
        childMarkers.forEach((marker: any) => {
          const props = (marker as any).properties;
          if (props && props.paymentStatus) {
            statusCounts[props.paymentStatus as keyof typeof statusCounts]++;
          }
        });
        
        // Determine cluster color based on dominant status
        let color = '#3b82f6'; // default blue
        if (statusCounts.overdue > statusCounts.paid && statusCounts.overdue > statusCounts.pending) {
          color = '#ef4444'; // red for overdue
        } else if (statusCounts.pending > statusCounts.paid) {
          color = '#eab308'; // yellow for pending
        } else if (statusCounts.paid > 0) {
          color = '#22c55e'; // green for paid
        }
        
        return new (L as any).DivIcon({
          html: `<div style="background-color: ${color}; border-radius: 50%; width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; color: white; font-weight: bold; font-size: 14px; box-shadow: 0 2px 8px rgba(0,0,0,0.3); border: 2px solid white;">${count}</div>`,
          className: 'marker-cluster',
          iconSize: [44, 44]
        });
      }
    });

    const createColoredMarkerIcon = (color: string) => {
      return L.divIcon({
        html: `<div style="
          background-color: ${color};
          width: 32px;
          height: 32px;
          border-radius: 50%;
          border: 3px solid white;
          box-shadow: 0 2px 8px rgba(0,0,0,0.3);
          display: flex;
          align-items: center;
          justify-content: center;
        ">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="white" stroke="white" stroke-width="2">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm3.5-9c.83 0 1.5-.67 1.5-1.5S16.33 8 15.5 8 14 8.67 14 9.5s.67 1.5 1.5 1.5zm-7 0c.83 0 1.5-.67 1.5-1.5S9.33 8 8.5 8 7 8.67 7 9.5 7.67 11 8.5 11z"/>
          </svg>
        </div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
        popupAnchor: [0, -16],
        className: 'colored-marker'
      });
    };

    filteredProperties.forEach((property) => {
      const color = getMarkerColor(property.paymentStatus);
      const icon = createColoredMarkerIcon(color);
      const marker = L.marker([property.lat!, property.lon!], { icon });
      (marker as any).properties = property;
      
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

      popupContent += `
        <div style="margin-top: 12px; padding-top: 8px; border-top: 1px solid #ddd; display: flex; gap: 8px;">
          <button id="edit-property-${property.id}" style="flex: 1; padding: 6px 12px; background-color: #1a7f1f; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: 500;">
            Редактировать
          </button>
        </div>
      </div>`;
      
      marker.bindPopup(popupContent);
      
      // Add edit button click handler
      marker.on('popupopen', () => {
        const editBtn = document.getElementById(`edit-property-${property.id}`);
        if (editBtn) {
          editBtn.addEventListener('click', () => {
            setEditingProperty(property);
            setShowEditDialog(true);
          });
        }
      });
      
      markerClusterGroup.addLayer(marker);
    });

    map.addLayer(markerClusterGroup);

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [isMapReady, filteredProperties]);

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

  return (
    <div className="container mx-auto p-6 space-y-6" data-testid="map-page">
      <div>
        <h1 className="text-3xl font-bold mb-2 flex items-center gap-2">
          <MapPin className="h-8 w-8" />
          Карта объектов
        </h1>
        <p className="text-muted-foreground">
          {properties && properties.length > 0
            ? `Отображено ${filteredProperties.filter(p => p.lat && p.lon).length} из ${properties.length} объектов`
            : "Нет объектов для отображения"}
          {failedCount > 0 && ` (${failedCount} не удалось определить)`}
        </p>
      </div>

      {/* Statistics Panel */}
      {properties && properties.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <Card>
            <CardContent className="pt-6">
              <div className="text-center">
                <p className="text-2xl font-bold text-primary">{statistics.total}</p>
                <p className="text-sm text-muted-foreground mt-1">Всего объектов</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="text-center">
                <p className="text-2xl font-bold text-green-600">{statistics.paid}</p>
                <p className="text-sm text-muted-foreground mt-1">Оплачено</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="text-center">
                <p className="text-2xl font-bold text-yellow-500">{statistics.pending}</p>
                <p className="text-sm text-muted-foreground mt-1">Ожидает</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="text-center">
                <p className="text-2xl font-bold text-red-600">{statistics.overdue}</p>
                <p className="text-sm text-muted-foreground mt-1">Просрочка</p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Filter and Search Controls */}
      {properties && properties.length > 0 && (
        <Card>
          <CardContent className="pt-6">
            <div className="space-y-4">
              {/* Search Input */}
              <div className="flex gap-2">
                <Input
                  placeholder="Поиск по адресу или арендатору..."
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  className="flex-1"
                  data-testid="input-map-search"
                />
                {searchText && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setSearchText("")}
                    data-testid="button-clear-search"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>

              {/* Status Filter Buttons */}
              <div className="flex gap-2 flex-wrap">
                <Button
                  variant={statusFilter === "all" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setStatusFilter("all")}
                  data-testid="button-filter-all"
                >
                  Все
                </Button>
                <Button
                  variant={statusFilter === "paid" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setStatusFilter("paid")}
                  className={statusFilter === "paid" ? "bg-green-600 hover:bg-green-700" : ""}
                  data-testid="button-filter-paid"
                >
                  <span className="h-2 w-2 rounded-full bg-green-600 mr-2" />
                  Оплачено
                </Button>
                <Button
                  variant={statusFilter === "pending" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setStatusFilter("pending")}
                  className={statusFilter === "pending" ? "bg-yellow-500 hover:bg-yellow-600" : ""}
                  data-testid="button-filter-pending"
                >
                  <span className="h-2 w-2 rounded-full bg-yellow-500 mr-2" />
                  Ожидает
                </Button>
                <Button
                  variant={statusFilter === "overdue" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setStatusFilter("overdue")}
                  className={statusFilter === "overdue" ? "bg-red-600 hover:bg-red-700" : ""}
                  data-testid="button-filter-overdue"
                >
                  <span className="h-2 w-2 rounded-full bg-red-600 mr-2" />
                  Просрочка
                </Button>
              </div>

              {/* Legend */}
              <div className="border-t pt-4">
                <p className="text-sm font-semibold mb-2">Легенда маркеров:</p>
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex items-center gap-2 text-sm">
                    <div className="h-4 w-4 rounded-full bg-green-600" />
                    <span>Оплачено</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <div className="h-4 w-4 rounded-full bg-red-600" />
                    <span>Просрочка</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <div className="h-4 w-4 rounded-full bg-yellow-500" />
                    <span>Ожидает оплаты</span>
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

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

      {editingProperty && (
        <PropertyDialog
          open={showEditDialog}
          onOpenChange={setShowEditDialog}
          property={editingProperty}
        />
      )}
    </div>
  );
}
