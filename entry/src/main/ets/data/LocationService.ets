import { abilityAccessCtrl, common, Permissions } from '@kit.AbilityKit';
import { geoLocationManager } from '@kit.LocationKit';
export interface LocationCandidate {
  province: string;
  city: string;
  district: string;
}
// Single, user-triggered location query. No tracking, uploads or background access.
export async function detectAdministrativeArea(context: common.UIAbilityContext): Promise<LocationCandidate> {
  const manager = abilityAccessCtrl.createAtManager();
  const permission: Permissions = 'ohos.permission.APPROXIMATELY_LOCATION';
  const grant = await manager.requestPermissionsFromUser(context, [permission]);
  if (!grant.authResults.length || grant.authResults[0] !== 0) throw new Error('未授予定位权限，请手动选择地区');
  if (!geoLocationManager.isLocationEnabled()) throw new Error('设备定位开关未开启，请手动选择地区');
  const point = await geoLocationManager.getCurrentLocation();
  if (!geoLocationManager.isGeocoderAvailable()) throw new Error('此设备不支持逆地理编码，请手动选择地区');
  const addresses = await geoLocationManager.getAddressesFromLocation({
    latitude: point.latitude, longitude: point.longitude, maxItems: 1, locale: 'zh'
  });
  if (!addresses.length) throw new Error('未识别出所在区县，请手动搜索');
  const address = addresses[0];
  const result: LocationCandidate = {
    province: address.administrativeArea || '',
    city: address.locality || address.subAdministrativeArea || '',
    district: address.subLocality || ''
  };
  if (!result.city && !result.district) throw new Error('定位结果缺少区县信息，请手动选择');
  return result;
}
