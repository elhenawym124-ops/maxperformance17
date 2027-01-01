/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo } from "react";
import { ShippingAutoError } from "./shippingCardTypes";

/** Shipped by hand: nothing at a carrier's system, so a waybill number is optional. */
const isManualShipment = (shipment: any) =>
  shipment?.carrierType === "MANUAL" &&
  (!shipment.shippingCompany || shipment.shippingCompany.integrationMode === "MANUAL");

export function useShipmentDetection(order: any) {
  const latestShipment = order?.shipment || (Array.isArray(order?.shipments) && order.shipments[0]) || null;
  const isCancelledManual = isManualShipment(latestShipment) && latestShipment.status === "CANCELLED";
  const shipment = isCancelledManual ? null : latestShipment;
  const existingTracking =
    shipment?.trackingNumber ||
    // The order copies the number of its last shipment, cancelled or not
    (isCancelledManual && order?.trackingNumber === latestShipment.trackingNumber ? null : order?.trackingNumber) ||
    order?.turboTrackingNumber ||
    order?.megaTrackingNumber ||
    order?.metadata?.trackingNumber ||
    shipment?.externalShipmentId ||
    null;

  const isManual = isManualShipment(shipment);
  const isManualWithoutNumber = !existingTracking && isManual;

  const shipmentMeta = useMemo(() => {
    const meta = shipment?.metadata || order?.metadata;
    if (!meta) return {};
    if (typeof meta === "object") return meta;
    try {
      return JSON.parse(meta);
    } catch {
      return {};
    }
  }, [shipment?.metadata, order?.metadata]);

  const isMega =
    shipment?.carrierType === "MEGA" ||
    order?.shippingCarrier === "MEGA" ||
    order?.carrierType === "MEGA" ||
    order?.providerKey === "MEGA" ||
    shipmentMeta?.shippingCarrier === "MEGA" ||
    shipmentMeta?.providerKey === "MEGA" ||
    Boolean(shipmentMeta?.megaTrackingNumber || order?.megaTrackingNumber) ||
    Boolean(shipment?.shippingCompany?.providerKey === "MEGA") ||
    shipment?.shippingCompany?.name?.toLowerCase().includes("mega") ||
    shipment?.shippingCompany?.name?.includes("ميجا") ||
    order?.shippingCompany?.name?.toLowerCase().includes("mega") ||
    order?.shippingCompany?.name?.includes("ميجا");

  const megaLiveStatus = isMega && (shipmentMeta?.megaProviderStatus || shipmentMeta?.megaMapsToSystem || shipmentMeta?.megaStatusAr)
    ? {
        providerKey: "MEGA",
        statusLabel: shipmentMeta?.megaStatusAr || shipmentMeta?.megaStatusEn || shipmentMeta?.megaMapsToSystem || null,
        statusNote: shipmentMeta?.megaNotes || shipmentMeta?.megaReason || null,
        providerStatus: shipmentMeta?.megaProviderStatus || null,
        statusId: shipmentMeta?.megaStatusId || null,
        images: Array.isArray(shipmentMeta?.megaImages) ? shipmentMeta.megaImages : [],
        source: "mega",
      }
    : null;

  const liveStatus = shipmentMeta?.liveStatus || shipmentMeta?.qpExpress || megaLiveStatus || null;

  const shippingAutoError = useMemo<ShippingAutoError | null>(() => {
    if (shipmentMeta?.shippingAutoError) {
      return shipmentMeta.shippingAutoError;
    }
    const notesStr = String(order?.notes || "");
    if (
      notesStr.includes("فشل إنشاء شحنة تربو تلقائياً") ||
      notesStr.includes("تعذر إنشاء شحنة تربو تلقائياً") ||
      notesStr.includes("تم تخطي الشحن التلقائي لتربو")
    ) {
      const isDataErr = /بيانات العميل|بيانات الشحن|هاتف|phone|محافظة|governorate|عنوان/i.test(notesStr);
      const match = notesStr.match(/\[(فشل إنشاء شحنة تربو تلقائياً|تعذر إنشاء شحنة تربو تلقائياً|تم تخطي الشحن التلقائي لتربو)[^\]]*\]/);
      const rawText = match ? match[0].replace(/[\[\]]/g, "") : notesStr;
      return {
        category: isDataErr ? "DATA_ERROR" : "SYSTEM_ERROR",
        code: isDataErr ? "DATA_VALIDATION_ERROR" : "SYSTEM_INTEGRATION_ERROR",
        message: rawText,
        actionHint: isDataErr
          ? "يرجى مراجعة وتعديل بيانات العميل (الهاتف، العنوان، أو المحافظة) من تفاصيل الطلب ثم إعادة المحاولة"
          : "يرجى مراجعة إعدادات الربط ومفتاح الـ API لشركة الشحن",
        provider: "TURBO",
      };
    }
    return null;
  }, [shipmentMeta?.shippingAutoError, order?.notes]);

  const isQpExpress =
    shipment?.carrierType === "QP_EXPRESS" ||
    order?.shippingCarrier === "QP_EXPRESS" ||
    order?.carrierType === "QP_EXPRESS" ||
    shipmentMeta?.shippingCarrier === "QP_EXPRESS" ||
    shipmentMeta?.carrier === "QP_EXPRESS" ||
    Boolean(shipmentMeta?.qpExpress) ||
    Boolean(shipmentMeta?.orderSerial) ||
    Boolean(shipment?.shippingCompany?.providerKey === "QP_EXPRESS") ||
    shipment?.shippingCompany?.name?.toLowerCase().includes("qp") ||
    shipment?.shippingCompany?.name?.includes("كيو بي") ||
    order?.shippingCompany?.name?.toLowerCase().includes("qp") ||
    order?.shippingCompany?.name?.includes("كيو بي");

  const isBosta =
    shipment?.carrierType === "BOSTA" ||
    order?.shippingCarrier === "BOSTA" ||
    order?.carrierType === "BOSTA" ||
    shipmentMeta?.shippingCarrier === "BOSTA" ||
    shipmentMeta?.carrier === "BOSTA" ||
    Boolean(shipmentMeta?.bostaDeliveryId || (shipment?.carrierType === "BOSTA" && shipment?.externalShipmentId)) ||
    Boolean(shipment?.shippingCompany?.providerKey === "BOSTA") ||
    shipment?.shippingCompany?.name?.toLowerCase().includes("bosta") ||
    shipment?.shippingCompany?.name?.includes("بوستا") ||
    order?.shippingCompany?.name?.toLowerCase().includes("bosta") ||
    order?.shippingCompany?.name?.includes("بوستا");

  const isTurbo =
    order?.carrierType === "TURBO" ||
    shipment?.carrierType === "TURBO" ||
    shipmentMeta?.carrier === "TURBO" ||
    Boolean(order?.turboTrackingNumber || order?.turboShipmentId);

  const existingCarrierName =
    shipment?.shippingCompany?.name ||
    order?.shippingCompany?.name ||
    (isQpExpress ? "كيو بي إكسبريس (QP Express)" : null) ||
    (isBosta ? "بوسطة (Bosta)" : null) ||
    (isTurbo ? "تربو (Turbo)" : null) ||
    (isMega ? "ميجا (Mega)" : null) ||
    (order?.carrierType && order.carrierType !== "MANUAL" ? order.carrierType : null) ||
    (shipment?.carrierType && shipment.carrierType !== "MANUAL" ? shipment.carrierType : null) ||
    (isManual ? "شحن يدوي" : "شركة الشحن");

  const shipmentStatus =
    liveStatus?.statusLabel ||
    shipment?.status ||
    order?.shipmentStatus ||
    order?.turboShipmentStatus ||
    "PENDING";

  return {
    shipment,
    existingTracking,
    isManual,
    isManualWithoutNumber,
    shipmentMeta,
    liveStatus,
    shippingAutoError,
    isQpExpress,
    isBosta,
    isTurbo,
    isMega,
    existingCarrierName,
    shipmentStatus,
  };
}
