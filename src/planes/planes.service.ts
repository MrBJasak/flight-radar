import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import { getBoundingBox, haversine } from '../utils/geo.utils';

@Injectable()
export class PlanesService {
  private readonly logger = new Logger(PlanesService.name);
  private readonly lat = parseFloat(process.env.LATITUDE);
  private readonly lon = parseFloat(process.env.LONGITUDE);
  private readonly radius = parseFloat(process.env.RADIUS_KM);
  private readonly interval = parseInt(
    process.env.CHECK_INTERVAL_MS || '30000',
  );
  private readonly expiryMs = 60 * 60 * 1000;

  private lastSeenPlanes = new Map<string, number>();

  onModuleInit() {
    this.logger.log('📡 Start nasłuchiwania OpenSky...');
    this.checkPlanes();
    setInterval(() => this.checkPlanes(), this.interval);
    setInterval(() => this.clearExpiredCache(), 10 * 60 * 1000);
  }

  async checkPlanes() {
    const { lamin, lamax, lomin, lomax } = getBoundingBox(
      this.lat,
      this.lon,
      this.radius,
    );

    try {
      const res = await axios.get(
        'https://opensky-network.org/api/states/all',
        {
          params: { lamin, lamax, lomin, lomax },
        },
      );

      const planes = res.data.states || [];
      const now = Date.now();
      for (const plane of planes) {
        const icao = plane[0];
        const callsign = plane[1];
        const lon = plane[5];
        const lat = plane[6];
        const alt = plane[7];

        if (!lat || !lon) continue;

        const dist = haversine(this.lat, this.lon, lat, lon);
        if (dist <= this.radius) {
          const lastSeen = this.lastSeenPlanes.get(icao);
          if (!lastSeen || now - lastSeen > this.expiryMs) {
            this.logger.log(
              `✈️ ${callsign || 'Unknown'} (${icao}) - ${lat.toFixed(4)}, ${lon.toFixed(4)} - ${alt ? `${alt} m` : 'No altitude'}`,
            );
            this.lastSeenPlanes.set(icao, now);
          }
        }
      }
    } catch (err) {
      this.logger.error(`Błąd podczas pobierania samolotów: ${err.message}`);
    }
  }

  private clearExpiredCache() {
    const now = Date.now();
    for (const [icao, timestamp] of this.lastSeenPlanes.entries()) {
      if (now - timestamp > this.expiryMs) {
        this.lastSeenPlanes.delete(icao);
      }
    }
    this.logger.log('🧹 Wyczyszczono przestarzałe wpisy z lastSeenPlanes');
  }
}
