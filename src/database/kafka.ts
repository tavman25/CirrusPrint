import { Kafka, Producer, Consumer, logLevel } from 'kafkajs';
import { config } from '@/config/index.js';
import { logger } from '@/utils/logger.js';

let kafka: Kafka | null = null;
let producer: Producer | null = null;
let consumer: Consumer | null = null;

export async function initializeKafka() {
  if (kafka && producer) {
    return { kafka, producer, consumer };
  }

  kafka = new Kafka({
    clientId: config.app.name,
    brokers: config.kafka.brokers,
    logLevel: config.app.env === 'production' ? logLevel.ERROR : logLevel.DEBUG,
  });

  producer = kafka.producer({
    idempotent: true,
    maxInFlightRequests: 5,
    compression: 1, // Gzip compression
  });

  consumer = kafka.consumer({
    groupId: config.kafka.groupId,
    sessionTimeout: 30000,
    heartbeatInterval: 3000,
  });

  await producer.connect();
  await consumer.connect();

  logger.info('Kafka initialized');

  return { kafka, producer, consumer };
}

export function getProducer(): Producer {
  if (!producer) {
    throw new Error('Kafka producer not initialized. Call initializeKafka() first.');
  }
  return producer;
}

export function getConsumer(): Consumer {
  if (!consumer) {
    throw new Error('Kafka consumer not initialized. Call initializeKafka() first.');
  }
  return consumer;
}

export async function publishEvent(
  topic: string,
  event: {
    type: string;
    timestamp: Date;
    data: unknown;
    correlationId: string;
  }
): Promise<void> {
  const prod = getProducer();

  await prod.send({
    topic,
    messages: [
      {
        key: event.correlationId,
        value: JSON.stringify(event),
        timestamp: Date.now().toString(),
      },
    ],
    acks: -1, // Wait for all replicas
  });

  logger.debug(`Published event: ${event.type} to topic: ${topic}`);
}

export async function subscribeTopic(
  topic: string,
  fromBeginning: boolean = false
): Promise<void> {
  const cons = getConsumer();

  await cons.subscribe({
    topic,
    fromBeginning,
  });

  logger.info(`Subscribed to topic: ${topic}`);
}

export async function runConsumer(
  callback: (message: {
    topic: string;
    partition: number;
    key: string | null;
    value: string | null;
    offset: string;
    timestamp: string;
  }) => Promise<void>
): Promise<void> {
  const cons = getConsumer();

  await cons.run({
    eachMessage: async ({ topic, partition, message }) => {
      try {
        await callback({
          topic,
          partition,
          key: message.key?.toString() || null,
          value: message.value?.toString() || null,
          offset: message.offset,
          timestamp: message.timestamp,
        });
      } catch (error) {
        logger.error(`Error processing message from ${topic}:`, error);
      }
    },
  });
}

export async function closeKafka(): Promise<void> {
  if (producer) {
    await producer.disconnect();
  }

  if (consumer) {
    await consumer.disconnect();
  }

  producer = null;
  consumer = null;
  kafka = null;

  logger.info('Kafka connections closed');
}
