import { RedisClient } from "bun";

// Create a custom client (you can also allow it to read from REDIS_URL)
const client = new RedisClient("redis://localhost:6379");


await client.connect();

export default client;
