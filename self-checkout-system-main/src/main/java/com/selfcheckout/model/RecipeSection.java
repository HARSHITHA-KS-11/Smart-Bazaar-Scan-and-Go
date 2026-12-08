package com.selfcheckout.model;

import java.util.List;

public class RecipeSection {

    private final String heading;
    private final List<String> lines;

    public RecipeSection(String heading, List<String> lines) {
        this.heading = heading;
        this.lines = lines;
    }

    public String getHeading() {
        return heading;
    }

    public List<String> getLines() {
        return lines;
    }
}
