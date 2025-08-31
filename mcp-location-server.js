#!/usr/bin/env node

const { Server } = require('@modelcontextprotocol/sdk/server/index.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { 
  ListToolsRequestSchema, 
  CallToolRequestSchema 
} = require('@modelcontextprotocol/sdk/types.js');
const { exec } = require('child_process');
const { promisify } = require('util');
const https = require('https');

const execAsync = promisify(exec);

class LocationMCPServer {
  constructor() {
    this.server = new Server(
      {
        name: 'termux-location',
        version: '1.0.0',
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.setupHandlers();
  }

  setupHandlers() {
    // List available tools
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        {
          name: 'get_location',
          description: 'Get comprehensive location data including GPS coordinates and nearby Wikipedia points of interest',
          inputSchema: {
            type: 'object',
            properties: {
              provider: {
                type: 'string',
                enum: ['gps', 'network', 'passive'],
                description: 'Location provider to use',
                default: 'gps'
              },
              request: {
                type: 'string',
                enum: ['once', 'last', 'updates'],
                description: 'Request type: once for single update, last for cached, updates for continuous',
                default: 'once'
              },
              includeNearby: {
                type: 'boolean',
                description: 'Include nearby Wikipedia locations',
                default: true
              },
              radius: {
                type: 'number',
                description: 'Search radius for nearby locations in meters (default: 1000, max: 10000)',
                default: 1000
              },
              limit: {
                type: 'number',
                description: 'Maximum number of nearby results (default: 10, max: 50)',
                default: 10
              }
            }
          }
        }
      ]
    }));

    // Handle tool calls
    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      switch (name) {
        case 'get_location':
          return await this.getLocation(args);
        
        default:
          throw new Error(`Unknown tool: ${name}`);
      }
    });
  }

  async getLocation(args = {}) {
    const provider = args.provider || 'gps';
    const request = args.request || 'once';
    const includeNearby = args.includeNearby !== false;
    const radius = Math.min(args.radius || 1000, 10000);
    const limit = Math.min(args.limit || 10, 50);
    
    try {
      // Check if termux-location is available
      const termuxBinPath = '/data/data/com.termux/files/usr/bin';
      const termuxLocation = `${termuxBinPath}/termux-location`;
      
      try {
        await execAsync(`test -x ${termuxLocation}`);
      } catch {
        throw new Error('termux-location not found. Please install termux-api package.');
      }
      
      // Get GPS location
      const { stdout, stderr } = await execAsync(
        `${termuxLocation} -p ${provider} -r ${request}`
      );
      
      if (stderr) {
        throw new Error(`termux-location error: ${stderr}`);
      }
      
      let location;
      try {
        location = JSON.parse(stdout);
      } catch (e) {
        throw new Error(`Failed to parse location data: ${e.message}`);
      }
      
      // Build response with GPS data
      const response = {
        status: 'success',
        coordinates: {
          latitude: location.latitude,
          longitude: location.longitude,
          altitude: location.altitude,
          accuracy: location.accuracy,
          bearing: location.bearing,
          speed: location.speed,
          provider: location.provider,
          timestamp: new Date().toISOString()
        }
      };
      
      // Add nearby Wikipedia locations if requested
      if (includeNearby && location.latitude && location.longitude) {
        try {
          const nearbyData = await this.getNearbyWikipediaLocations(
            location.latitude,
            location.longitude,
            radius,
            limit
          );
          response.nearby = nearbyData;
        } catch (error) {
          response.nearbyError = `Could not fetch nearby locations: ${error.message}`;
        }
      }
      
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(response, null, 2)
          }
        ]
      };
      
    } catch (error) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              status: 'error',
              message: error.message
            }, null, 2)
          }
        ]
      };
    }
  }

  async getNearbyWikipediaLocations(latitude, longitude, radius, limit) {
    return new Promise((resolve, reject) => {
      const params = new URLSearchParams({
        action: 'query',
        list: 'geosearch',
        gscoord: `${latitude}|${longitude}`,
        gsradius: radius.toString(),
        gslimit: limit.toString(),
        format: 'json',
        origin: '*'
      });

      const url = `https://en.wikipedia.org/w/api.php?${params.toString()}`;
      
      const options = {
        headers: {
          'User-Agent': 'TermuxLocationMCP/1.0 (https://github.com/GlassOnTin/termux-mcp-location)'
        }
      };

      https.get(url, options, (res) => {
        let data = '';
        
        res.on('data', (chunk) => {
          data += chunk;
        });

        res.on('end', () => {
          try {
            const response = JSON.parse(data);
            const locations = response.query?.geosearch || [];
            
            // Calculate distances and sort by distance
            const locationsWithDistance = locations.map(loc => {
              const distance = this.calculateDistance(
                latitude, 
                longitude, 
                loc.lat, 
                loc.lon
              );
              return {
                title: loc.title,
                pageid: loc.pageid,
                latitude: loc.lat,
                longitude: loc.lon,
                distance: Math.round(distance),
                url: `https://en.wikipedia.org/?curid=${loc.pageid}`
              };
            }).sort((a, b) => a.distance - b.distance);

            resolve({
              searchRadius: radius,
              locations: locationsWithDistance,
              count: locationsWithDistance.length
            });
          } catch (error) {
            reject(new Error(`Failed to parse Wikipedia response: ${error.message}`));
          }
        });
      }).on('error', (error) => {
        reject(new Error(`Failed to fetch Wikipedia locations: ${error.message}`));
      });
    });
  }

  // Helper function to calculate distance between two coordinates in meters
  calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371e3; // Earth's radius in meters
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180;
    const Δλ = (lon2 - lon1) * Math.PI / 180;

    const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
              Math.cos(φ1) * Math.cos(φ2) *
              Math.sin(Δλ/2) * Math.sin(Δλ/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));

    return R * c;
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    // MCP servers communicate via stdio, so this message goes to the log file
    // Don't write to stderr as it may interfere with the protocol
  }
}

const server = new LocationMCPServer();
server.run().catch(console.error);