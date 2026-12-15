package com.oran.twin.digitaltwin;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.eclipse.paho.client.mqttv3.MqttMessage;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.mockito.ArgumentCaptor;
import static org.mockito.Mockito.*;
import static org.junit.jupiter.api.Assertions.*;
class TwinMqttClientTest {
 @Test void validMqttMessageArchivesRawPayloadAndPushesSnapshotWithoutWritingSimulation()throws Exception{
  var telemetry=new TwinTelemetry(new ObjectMapper());var history=mock(TwinObservationRepository.class);var push=mock(SimpMessagingTemplate.class);
  var client=new TwinMqttClient(telemetry,history,push);
  String json="[{\"gnb_id\":\"133\",\"timestamp\":1795762310,\"cells\":[]}]";
  client.messageArrived("gnb/pm/cell",new MqttMessage(json.getBytes()));
  var captor=ArgumentCaptor.forClass(TwinObservation.class);verify(history).save(captor.capture());
  assertEquals(json,captor.getValue().payloadJson);assertEquals("gnb/pm/cell",captor.getValue().topic);
  assertEquals(1,telemetry.snapshot().path("gnbs").size());verify(push).convertAndSend(eq("/topic/digital-twin"),any(Object.class));client.stop();
 }
 @Test void malformedMessageIsNotPublishedOrArchived(){
  var history=mock(TwinObservationRepository.class);var push=mock(SimpMessagingTemplate.class);var client=new TwinMqttClient(new TwinTelemetry(new ObjectMapper()),history,push);
  client.messageArrived("gnb/pm/cell",new MqttMessage("{}".getBytes()));verifyNoInteractions(history,push);client.stop();
 }
 @Test void ignoredGnbDoesNotPublishOrCreateHistory(){
  var history=mock(TwinObservationRepository.class);var push=mock(SimpMessagingTemplate.class);var client=new TwinMqttClient(new TwinTelemetry(new ObjectMapper()),history,push);
  client.messageArrived("gnb/pm/cell",new MqttMessage("[{\"gnb_id\":\"610\",\"timestamp\":1795762310,\"cells\":[]}]".getBytes()));
  verifyNoInteractions(history,push);client.stop();
 }

}
