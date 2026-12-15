package com.oran.twin.dto;

import java.util.List;
import java.io.IOException;
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;

public record RadioControlConfig(
        @JsonDeserialize(using=StrictLong.class) Long gnbId, String ruId,
        @JsonDeserialize(using=StrictInteger.class) Integer ueRatioEdge,
        @JsonDeserialize(using=StrictInteger.class) Integer ueRatioCenter, List<Block> blocks) {
    public record Block(@JsonDeserialize(using=StrictInteger.class) Integer rbStart,
            @JsonDeserialize(using=StrictInteger.class) Integer rbWidth,
            @JsonDeserialize(using=StrictInteger.class) Integer interfered, List<String> ueIds) {}
    public static class StrictInteger extends JsonDeserializer<Integer> {
        @Override public Integer deserialize(JsonParser parser, DeserializationContext context) throws IOException {
            if (parser.currentToken()!=JsonToken.VALUE_NUMBER_INT)
                return (Integer)context.handleUnexpectedToken(Integer.class,parser);
            return parser.getIntValue();
        }
    }
    public static class StrictLong extends JsonDeserializer<Long> {
        @Override public Long deserialize(JsonParser parser, DeserializationContext context) throws IOException {
            if (parser.currentToken()!=JsonToken.VALUE_NUMBER_INT)
                return (Long)context.handleUnexpectedToken(Long.class,parser);
            return parser.getLongValue();
        }
    }
}
