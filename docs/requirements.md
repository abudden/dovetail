# Requirements

Dovetail Designer is intended to be a tool for choosing a dovetail layout for boxes and other types of cabinet work.

The requirements below are expected to evolve with time.

## Core Aims

- An intuitive tool to create 2D representations and 3D models of boxes with dovetailed corners.

- Flexible in terms of type of box and style of dovetail.

- The ability to specify the dimensions of the box in millimetres:
    - Required:
        - Board width (across joint)
        - Thickness (typically the same for the tail board and the pin board but may be different)
    - Optional (but required for 3D STEP export of an entire box)
        - Length of the tail board
        - Length of the pin board

- Support for lots of different configurations and types of dovetails, including all valid combinations of:
    - Dovetail styles:
        - Through dovetails
        - Lapped (half-blind) dovetails
        - Secret (blind lap) dovetails
        - Secret mitre (full-blind) dovetails (shown translucent or wireframe)
    - Box angles:
        - Square (90°)
        - Bevelled (one side sloped at a specified angle)
        - Double bevel (both sides sloped at a specified angle)
    - Dovetail angles
        - 1:8
        - 1:7
        - 1:6
        - Custom (either as ratio or angle)
    - Spacing
        - Equal spacing and sizing
        - Equal spacing and sizing with different gaps at the end
        - Progressions of spacing (getting narrower or wider towards the centre)
    - Double dovetails (with a contrasting wood)
    - Houndstooth dovetails of different styles
    - Mitred dovetails (on one or both edges)
    - Offset edges (on one or both edges)
    - Pins at the outside or tails at the outside

- Ability to choose number of tails or number of pins, width of tails or pins, width of edge tails or pins etc.

- Dynamic update of count / size with sliders or similar to allow different layouts and designed to be tried out quickly.

- Ability to specify minimum chisel size (default: 2 mm) in millimetres and have an automatic layout (of the specified) type proposed with the narrowest gap in the pins being sized to the minimum chisel size.

- The ability to export the result in any or all of the following formats:
    - Nodus SVG representing the view of the two joining faces (with optional dimensions from a chosen edge).
    - DXF representing the same
    - 3D STEP file of the entire box (with identical joints on all corners) if the length of the boards are entered or just of the corner.
    - Simple textual list of distances from each edge for marking along the end of a board.

- Fit into the cgtk.co.uk website layout but have a full-screen button (like the [STEP Viewer](https://www.cgtk.co.uk/software/stepviewer)).  Also able to work easily on mobile phones with touch screens.

- 3D model must support rotate/pan/zoom with a 3Dconnexion Space Mouse (the implementation of this can be copied from the STEP Viewer); mouse movement of the 3D model should follow the STEP viewer's implementation.  The 2D view must support pan/zoom with a Space Mouse or panning with middle-click and drag / zooming with the mouse scroll wheel.

- The default view should be 2D (showing the face of both the tail board and pin board), scaled to fit

- The 3D view default angle should be looking into the corner of the joint, scaled to fit.  If no tail and pin board lengths have been entered, just show the joint and about 10 board thicknesses behind it.

- The rendering should make it obvious which are the two boards (i.e. they shouldn't be the same colour).

## Reference photos

There are some photos of dovetail layouts in the [boxes](https://www.cgtk.co.uk/woodwork/boxes) section of my website.  That is far from exhaustive, but the tea caddies show examples of offset edges, many boxes have mitred dovetails (e.g. the rear of the [sycamore drawer box](https://www.cgtk.co.uk/woodwork/boxes/sycamoredrawerbox).

Many other photos of dovetail layouts are available on-line.

## Implementation

The implementation must work in the www.cgtk.co.uk website layout.  Using abudden/stepviewer as a template for the project structure is sensible, but the user-interface is expected to be taller (due to the amount of configuration) than the step viewer.  It will be hosted statically (so no cloud / server interaction is allowed).
