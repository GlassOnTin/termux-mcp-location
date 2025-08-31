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
                description: 'Location provider to use (default: gps)'
              },
              request: {
                type: 'string',
                enum: ['once', 'last', 'updates'],
                description: 'Request type: once for single update, last for cached, updates for continuous (default: once)'
              },
              includeNearby: {
                type: 'boolean',
                description: 'Include nearby Wikipedia locations (default: true)'
              },
              radius: {
                type: 'number',
                description: 'Search radius for nearby locations in meters (default: 1000, max: 10000)'
              },
              limit: {
                type: 'number',
                description: 'Maximum number of nearby results (default: 10, max: 50)'
              }
            },
            required: []
          }
        },
        {
          name: 'get_directions',
          description: 'Get routing directions between two points',
          inputSchema: {
            type: 'object',
            properties: {
              start_lat: {
                type: 'number',
                description: 'Starting latitude (uses current location if not provided)'
              },
              start_lon: {
                type: 'number',
                description: 'Starting longitude (uses current location if not provided)'
              },
              end_lat: {
                type: 'number',
                description: 'Destination latitude'
              },
              end_lon: {
                type: 'number',
                description: 'Destination longitude'
              },
              mode: {
                type: 'string',
                enum: ['driving', 'walking', 'cycling'],
                description: 'Transportation mode (default: driving)'
              }
            },
            required: ['end_lat', 'end_lon']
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
        
        case 'get_directions':
          return await this.getDirections(args);
        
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

  async getDirections(args = {}) {
    try {
      // Get current location if start point not provided
      if (!args.start_lat || !args.start_lon) {
        const termuxBinPath = '/data/data/com.termux/files/usr/bin';
        const termuxLocation = `${termuxBinPath}/termux-location`;
        
        const { stdout, stderr } = await execAsync(
          `${termuxLocation} -p gps -r once`
        );
        
        if (stderr) {
          throw new Error(`Failed to get current location: ${stderr}`);
        }
        
        const location = JSON.parse(stdout);
        args.start_lat = location.latitude;
        args.start_lon = location.longitude;
      }
      
      const mode = args.mode || 'driving';
      
      // Use appropriate OSRM server based on mode
      // The project-osrm.org demo server only supports driving
      // OpenStreetMap provides separate servers for each mode
      let baseUrl;
      if (mode === 'walking') {
        baseUrl = 'https://routing.openstreetmap.de/routed-foot/route/v1/driving';
      } else if (mode === 'cycling') {
        baseUrl = 'https://routing.openstreetmap.de/routed-bike/route/v1/driving';
      } else {
        baseUrl = 'https://router.project-osrm.org/route/v1/driving';
      }
      
      const url = `${baseUrl}/${args.start_lon},${args.start_lat};${args.end_lon},${args.end_lat}?overview=full&steps=true&geometries=geojson`;
      
      return new Promise((resolve, reject) => {
        https.get(url.replace('http://', 'https://'), (res) => {
          let data = '';
          
          res.on('data', (chunk) => {
            data += chunk;
          });
          
          res.on('end', () => {
            try {
              const response = JSON.parse(data);
              
              if (response.code !== 'Ok') {
                throw new Error(response.message || 'Routing failed');
              }
              
              const route = response.routes[0];
              const legs = route.legs[0];
              
              // Format the steps with proper instructions
              const steps = legs.steps.map((step, index) => {
                // Build human-readable instruction
                let instruction;
                const streetName = step.name || '';
                const maneuverType = step.maneuver.type;
                const modifier = step.maneuver.modifier;
                
                if (maneuverType === 'depart') {
                  instruction = streetName ? `Start on ${streetName}` : 'Start';
                } else if (maneuverType === 'arrive') {
                  instruction = 'Arrive at destination';
                } else if (maneuverType === 'turn') {
                  const turnDirection = modifier || '';
                  instruction = streetName ? 
                    `Turn ${turnDirection} onto ${streetName}` : 
                    `Turn ${turnDirection}`;
                } else if (maneuverType === 'end of road') {
                  const turnDirection = modifier || '';
                  instruction = streetName ? 
                    `At end of road, turn ${turnDirection} onto ${streetName}` : 
                    `At end of road, turn ${turnDirection}`;
                } else {
                  instruction = streetName ? 
                    `Continue on ${streetName}` : 
                    `Continue`;
                }
                
                return {
                  instruction: instruction.trim(),
                  distance: Math.round(step.distance),
                  duration: Math.round(step.duration),
                  streetName: streetName,
                  maneuverType: maneuverType,
                  direction: modifier || ''
                };
              });
              
              resolve({
                content: [
                  {
                    type: 'text',
                    text: JSON.stringify({
                      status: 'success',
                      start: {
                        latitude: args.start_lat,
                        longitude: args.start_lon
                      },
                      destination: {
                        latitude: args.end_lat,
                        longitude: args.end_lon
                      },
                      route: {
                        distance: Math.round(route.distance),
                        duration: Math.round(route.duration),
                        durationMinutes: Math.round(route.duration / 60),
                        mode: mode,
                        steps: steps,
                        summary: `${route.distance < 1000 ? `${Math.round(route.distance)}m` : `${(route.distance / 1000).toFixed(1)}km`}, ${Math.round(route.duration / 60)} mins`
                      }
                    }, null, 2)
                  }
                ]
              });
            } catch (error) {
              reject(new Error(`Failed to parse routing response: ${error.message}`));
            }
          });
        }).on('error', (error) => {
          reject(new Error(`Failed to fetch directions: ${error.message}`));
        });
      });
      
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