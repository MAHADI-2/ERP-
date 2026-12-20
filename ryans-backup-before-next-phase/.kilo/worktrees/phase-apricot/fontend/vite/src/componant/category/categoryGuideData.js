const createGuide = (intro, priceLevels, types, useCases, checks, comparisons, accessories, faqs) => ({
    intro,
    priceLevels,
    types,
    useCases,
    checks,
    comparisons,
    accessories,
    faqs,
});

export const categoryGuides = {
    laptop: createGuide(
        "Laptop prices in Bangladesh reflect processor generation, memory, SSD capacity, screen quality, graphics, and build. Choose a configuration for your workload rather than comparing model names alone; keyboard layout, portability, battery condition, and local warranty also matter.",
        [
            ["Entry level", "Suitable for browsing, online classes, documents, and other light daily tasks. Confirm that memory and storage are adequate for the applications you use."],
            ["Mid-range", "A balanced choice for heavier multitasking and study or office workloads. Compare display quality, upgrade options, and processor generation."],
            ["Performance", "Designed for demanding development, creative work, or gaming. Check graphics capability, cooling, power requirements, and weight as well as headline specifications."],
        ],
        [
            ["Everyday laptop", "Portable systems for study, web use, and office documents."],
            ["Business laptop", "Models focused on productivity, connectivity, and regular travel."],
            ["Gaming laptop", "Higher-performance systems with discrete graphics and stronger cooling."],
            ["Ultrabook or convertible", "Thin or flexible designs for users who value mobility and touch or tablet-style use."],
        ],
        [
            ["Study & everyday", "Prioritize a comfortable display and keyboard, reliable battery life, and enough memory for browser tabs and classes."],
            ["Office & development", "Compare processor performance, memory capacity, keyboard comfort, ports, and support for your required software."],
            ["Gaming & creative work", "Balance graphics, processor, cooling, screen refresh and color, and the laptop's weight and power adapter."],
        ],
        [
            ["Processor & generation", "Compare the exact processor model and generation against the programs you run; product family names alone do not guarantee equal performance."],
            ["RAM & upgradeability", "Check installed capacity, whether memory is soldered, and the maximum supported configuration."],
            ["SSD capacity", "Confirm drive type and usable capacity, and check whether an additional drive can be installed."],
            ["Display", "Compare size, resolution, brightness, refresh rate, and color needs for your work."],
            ["Graphics, cooling & battery", "Verify whether graphics are integrated or discrete and consider cooling, battery life, and adapter size for your workload."],
            ["Ports, keyboard & warranty", "Check the ports and keyboard layout you need and confirm the exact warranty and service terms with the seller."],
        ],
        [
            ["Processor", "Exact model, generation, and core configuration", "Helps predict performance in your real applications."],
            ["Memory", "Capacity, upgradeability, and channel configuration", "Affects multitasking and future flexibility."],
            ["Display", "Resolution, panel characteristics, brightness, refresh", "Changes comfort and suitability for design or gaming."],
            ["Graphics", "Integrated or discrete model and cooling design", "Important for 3D, video, and many games."],
        ],
        ["Laptop sleeve or bag sized to the device", "USB-C hub or dock after checking supported ports and charging", "Cooling stand or external mouse for desk use"],
        [
            ["How should I compare laptop prices?", "Compare the full processor model, memory, SSD, display, graphics, and warranty configuration; similar product names can describe different specifications."],
            ["Can laptop RAM or SSD be upgraded?", "It depends on the exact model. Check its service manual or official specifications before buying if upgrades matter."],
            ["Is a dedicated graphics card necessary?", "Only for workloads that use it, such as many games or GPU-assisted creative applications; it can add cost, heat, and power use."],
        ]
    ),
    desktop: createGuide(
        "Desktop PC value depends on the balance of processor, graphics, memory, storage, power supply, cooling, and upgrade compatibility. Compare a complete system's components and warranty rather than judging by the processor or graphics label alone.",
        [
            ["Basic desktop", "For office documents, browsing, and point-of-sale tasks; confirm that the selected system has the connections and software support you need."],
            ["General-purpose", "A flexible configuration for multitasking, home work, and moderate creative applications."],
            ["High-performance", "For demanding rendering, engineering, or gaming; account for graphics, power, cooling, and future component upgrades."],
        ],
        [
            ["Office desktop", "Compact or standard systems for everyday productivity."],
            ["All-in-one PC", "Computer and display combined for a simpler desk setup."],
            ["Custom desktop", "A configurable system whose component compatibility and assembly quality should be checked."],
            ["Mini PC", "A small footprint option for lighter workloads and space-constrained desks."],
        ],
        [
            ["Office & home", "Prioritize quiet operation, reliable connectivity, and a configuration matched to your software."],
            ["Design & engineering", "Check application requirements for CPU, GPU, memory, and storage."],
            ["Upgrade-ready setup", "Review motherboard slots, case dimensions, power supply capacity, and cooling before choosing parts."],
        ],
        [
            ["Processor & motherboard", "Confirm the exact models, socket compatibility, chipset features, and intended workload."],
            ["Graphics & display outputs", "Check the GPU model or integrated graphics and ensure its outputs match your display."],
            ["Memory & storage", "Compare capacity, generation, free slots, SSD type, and expansion options."],
            ["Power & cooling", "Check power-supply quality and capacity, airflow, and cooling for the installed components."],
            ["Case & upgrade space", "Verify component dimensions, drive bays, and available expansion slots."],
            ["Operating system & support", "Confirm what software is included and clarify system, component, and service warranties."],
        ],
        [
            ["Processor and board", "Exact models, socket, chipset, and supported memory", "Defines performance and compatible upgrade options."],
            ["Graphics", "GPU model, memory, outputs, and cooling", "Determines graphics capability and supported displays."],
            ["Power supply", "Capacity, connectors, and protection features", "Must safely support the complete component configuration."],
            ["Storage", "SSD interface, capacity, and free expansion slots", "Affects load times and room for projects."],
        ],
        ["Surge-protected power strip or UPS sized for the system", "Monitor matched to the graphics outputs and work", "Keyboard, mouse, and webcam as required"],
        [
            ["Should I buy a prebuilt or custom desktop?", "Compare the complete component list, assembly support, upgrade options, and warranty terms; either can be suitable when the details are clear."],
            ["What matters most for future upgrades?", "Check motherboard compatibility, free memory and storage slots, case clearance, and power-supply headroom."],
            ["Do I need a separate graphics card?", "Not for every task. Match graphics capability to the software and games you actually use."],
        ]
    ),
    server: createGuide(
        "Server selection starts with workload, user count, uptime needs, and the software stack. Compare processor and memory capacity alongside storage redundancy, networking, remote management, power, and the service response available in Bangladesh.",
        [
            ["Small deployment", "For a limited number of users or services; verify workload requirements and growth expectations first."],
            ["Business workload", "A balanced platform for virtualization, file services, or business applications with suitable memory and storage options."],
            ["Critical or expandable", "For heavier workloads and growth; plan redundancy, management, backup, cooling, and support as part of the total cost."],
        ],
        [
            ["Tower server", "A standalone form factor suited to small server rooms or offices."],
            ["Rack server", "Designed for rack installations; verify rack depth, rails, airflow, and noise."],
            ["Storage server", "Configured around drive count, capacity, and data-protection requirements."],
            ["Server components", "Memory, drives, controllers, and power components must match the specific platform."],
        ],
        [
            ["Virtualization", "Prioritize supported CPU features, memory capacity, and storage I/O for the expected virtual machines."],
            ["Business applications", "Check vendor software requirements, reliability features, backup plans, and management access."],
            ["File and backup services", "Plan usable capacity, redundancy, network throughput, and restore procedures."],
        ],
        [
            ["Workload compatibility", "Check application certification and capacity requirements before selecting a platform."],
            ["Memory & processor", "Confirm supported memory type, capacity, CPU options, and workload headroom."],
            ["Storage protection", "Understand drive bays, RAID/controller options, hot-swap capability, and backup needs."],
            ["Networking & management", "Verify network speeds, ports, remote management, and licensing requirements."],
            ["Power, cooling & noise", "Plan electrical load, airflow, room temperature, and operational noise."],
            ["Service & warranty", "Clarify response times, replacement coverage, firmware support, and local service arrangements."],
        ],
        [
            ["Compute", "CPU count, cores, memory support, and workload certification", "Determines application capacity and expansion."],
            ["Storage", "Drive type, bay count, controller, and redundancy", "Balances capacity, performance, and data availability."],
            ["Networking", "Port speed, count, transceivers, and redundancy", "Must match the existing network and throughput needs."],
            ["Management", "Remote console, firmware tools, and licensing", "Makes maintenance and diagnostics practical."],
        ],
        ["UPS sized for server and network load", "Compatible rails, cables, and transceivers", "Separate tested backup storage and monitoring tools"],
        [
            ["How do I size a server?", "List applications, concurrent users, storage growth, and availability requirements, then check those against vendor guidance."],
            ["Is RAID a backup?", "No. RAID can help maintain availability after a drive failure, but a separate tested backup is still needed."],
            ["What should I confirm about service?", "Ask for written warranty coverage, response expectations, replacement procedure, and firmware support for the exact system."],
        ]
    ),
    gaming: createGuide(
        "Gaming products vary widely by platform and workload. Compare the games and resolution you target, graphics performance, screen refresh, cooling, input latency, and compatibility; a higher headline specification is useful only when the rest of the system can support it.",
        [
            ["Casual gaming", "Choose equipment for the titles and display resolution you use; prioritize comfort and dependable compatibility."],
            ["Enthusiast", "Balance frame-rate targets with graphics, processor, display refresh, and cooling."],
            ["Competitive or creator", "Consider latency, high refresh, capture and streaming needs, and the reliability of the complete setup."],
        ],
        [
            ["Gaming laptop", "Portable gaming with integrated screen, battery, and thermal limits to consider."],
            ["Gaming desktop", "A larger upgradeable platform whose components should be assessed together."],
            ["Gaming monitor", "Displays with refresh and response characteristics suited to particular games."],
            ["Gaming peripherals", "Keyboards, mice, controllers, headsets, and chairs shaped around comfort and control."],
        ],
        [
            ["Competitive play", "Prioritize responsive input, suitable refresh, stable networking, and ergonomics."],
            ["Single-player gaming", "Match graphics capability and display resolution to the visual quality you prefer."],
            ["Streaming & creation", "Allow for capture, encoding, storage, audio, and cooling overhead beyond the game itself."],
        ],
        [
            ["Target resolution & frame rate", "Use game requirements and independent tests for the exact component models."],
            ["Display & input", "Check refresh, response behavior, adaptive sync, connection type, and preferred controls."],
            ["Thermals & acoustics", "Look for a cooling design that can sustain the intended workload without unacceptable noise."],
            ["Memory & storage", "Check capacity for games and background applications and available upgrade slots."],
            ["Network & compatibility", "Confirm wired or wireless needs, platform compatibility, and required ports."],
            ["Comfort & support", "Try fit where possible and check return, warranty, and service terms."],
        ],
        [
            ["Graphics and display", "GPU performance at target resolution, display refresh, and sync support", "These determine the visual experience together."],
            ["Input devices", "Connection, switches or sensor, layout, and ergonomics", "Control feel and comfort vary between users."],
            ["Audio", "Connection type, microphone, and spatial features", "Useful for communication and positional cues."],
            ["Network", "Ethernet/Wi-Fi generation, latency, and router compatibility", "Stable connection matters for online play."],
        ],
        ["Headset or microphone appropriate to the platform", "Mouse pad or controller suited to your play style", "UPS or surge protection for desktop equipment"],
        [
            ["Which gaming specifications matter most?", "Start with target games, resolution, and frame rate, then balance GPU, CPU, display, and cooling."],
            ["Is a gaming laptop suitable for travel?", "It can be portable, but weight, battery life under load, heat, and adapter size differ by model."],
            ["Should I buy the fastest refresh-rate display?", "Only if your system and games can produce useful frame rates and you value the smoother motion."],
        ]
    ),
    monitor: createGuide(
        "Monitor choice affects comfort and productivity as well as image quality. Compare panel size and resolution with viewing distance, then check connectivity, ergonomics, refresh behavior, brightness, and color needs for your applications.",
        [
            ["Everyday display", "A practical choice for documents and browsing; prioritize readable resolution, useful ports, and an adjustable position."],
            ["Productivity & creative", "Consider workspace, resolution, panel uniformity, color requirements, and ergonomics."],
            ["Gaming or specialist", "Compare refresh, response behavior, adaptive sync, HDR implementation, and your graphics connection."],
        ],
        [
            ["Office monitor", "General-purpose screens for documents and everyday work."],
            ["Gaming monitor", "Designed around refresh, response, and synchronization features."],
            ["Professional display", "Models emphasizing resolution, color workflow, or calibration features."],
            ["Ultrawide or high-resolution", "Larger workspaces that require desk space and compatible graphics outputs."],
        ],
        [
            ["Office & study", "Prioritize text clarity, adjustable stand, eye-level positioning, and suitable connections."],
            ["Design & editing", "Check color gamut, calibration, uniformity, resolution, and workflow compatibility."],
            ["Gaming", "Match refresh and resolution to the GPU and games you play."],
        ],
        [
            ["Size & resolution", "Consider viewing distance and operating-system scaling before choosing a pixel density."],
            ["Panel & color", "Check panel type, viewing angles, color coverage, and calibration needs."],
            ["Refresh & response", "Compare real-world motion performance and adaptive-sync support for gaming."],
            ["Ports & compatibility", "Confirm HDMI/DisplayPort/USB-C version, charging capability, and your device's output."],
            ["Ergonomics", "Check height, tilt, swivel, VESA mounting, and available desk space."],
            ["Pixels & warranty", "Ask about dead-pixel policy, return window, and panel warranty coverage."],
        ],
        [
            ["Resolution", "Pixel dimensions relative to screen size and viewing distance", "Determines workspace and text sharpness."],
            ["Panel", "Color, contrast, viewing angles, and uniformity", "Affects suitability for design and shared viewing."],
            ["Refresh", "Native refresh, response behavior, and sync compatibility", "Important for motion clarity and games."],
            ["Connectivity", "Inputs, USB hub, and USB-C power delivery", "Determines one-cable and multi-device options."],
        ],
        ["Monitor arm after checking VESA and weight support", "Correct video cable for the desired resolution and refresh", "Screen-cleaning cloth and suitable surge protection"],
        [
            ["What monitor resolution should I choose?", "Choose based on screen size, viewing distance, GPU capability, and how much workspace you need."],
            ["Is a high refresh rate useful for office work?", "It can make motion feel smoother, but prioritize resolution, ergonomics, and cost for mostly static work."],
            ["Does USB-C always charge a laptop?", "No. Check the monitor's USB-C power-delivery rating and the laptop's charging requirements."],
        ]
    ),
    television: createGuide(
        "Television prices depend on screen size, panel technology, resolution, picture processing, refresh behavior, and smart-platform support. Consider room size and viewing distance first, then compare the features you will actually use.",
        [
            ["Essential viewing", "Focus on suitable screen size, clear picture, reliable inputs, and the apps or devices you need."],
            ["Enhanced home viewing", "Compare panel characteristics, HDR format support, smart features, and audio connections."],
            ["Premium or gaming", "Evaluate refresh and latency, picture processing, local dimming or panel behavior, and sound-system integration."],
        ],
        [
            ["Smart television", "Connects to streaming apps and online services; check update and app support."],
            ["Large-screen television", "Immersive viewing where room layout, wall strength, and viewing distance matter."],
            ["Gaming television", "Look for supported refresh, low-latency modes, and suitable HDMI features."],
            ["Commercial or display TV", "Check operating duty cycle and installation requirements for the intended venue."],
        ],
        [
            ["Movies & streaming", "Compare picture quality, supported streaming apps, and a sound setup suited to the room."],
            ["Sports & broadcast", "Consider motion handling, screen size, viewing angles, and available broadcast sources."],
            ["Console gaming", "Check input lag, variable refresh support, and the exact capabilities of the HDMI ports."],
        ],
        [
            ["Screen size & distance", "Measure the room, seating position, and installation space before selecting a screen."],
            ["Panel & picture", "Compare brightness, contrast, viewing angles, and supported HDR formats in context."],
            ["Smart platform", "Check desired apps, update expectations, connectivity, and privacy settings."],
            ["Inputs & gaming", "Confirm port count and features for consoles, receivers, and set-top boxes."],
            ["Audio & mounting", "Plan speaker or soundbar connections and verify VESA pattern and wall support."],
            ["Delivery & warranty", "Ask about safe delivery, installation responsibility, panel coverage, and return conditions."],
        ],
        [
            ["Panel and HDR", "Brightness, contrast, viewing angle, and format support", "These affect picture quality in your room."],
            ["Motion", "Native refresh and motion processing", "Relevant for sports and fast-moving content."],
            ["Smart features", "Apps, update policy, voice features, and network", "Determines everyday usability and support."],
            ["Connections", "HDMI features, eARC, USB, and audio output", "Must suit your source devices and sound system."],
        ],
        ["Wall mount verified for VESA, size, and weight", "Soundbar or receiver with compatible audio return", "Surge protection suitable for the installation"],
        [
            ["How do I choose television size?", "Measure viewing distance and furniture or wall space; larger is not automatically more comfortable."],
            ["Does HDR guarantee better picture quality?", "No. Brightness, contrast, panel capability, and the content all affect the result."],
            ["What should I check for console gaming?", "Verify the exact HDMI input features, supported refresh, variable refresh, and low-latency mode."],
        ]
    ),
    tablet: createGuide(
        "Tablet selection is about balancing screen size, operating system, performance, portability, battery life, and accessories. Check whether the apps you need support pen input, keyboard use, or desktop-style multitasking before choosing a model.",
        [
            ["Reading & everyday", "For browsing, video, and reading; prioritize comfortable screen size, battery, and a manageable weight."],
            ["Study & productivity", "Consider storage, multitasking, keyboard and pen support, and software compatibility."],
            ["Creative & specialist", "Check display characteristics, stylus performance, memory, and application requirements."],
        ],
        [
            ["Everyday tablet", "For web, media, and communication."],
            ["Productivity tablet", "Supports keyboard accessories and more involved multitasking."],
            ["Graphics tablet", "A pen-focused device for illustration, notes, or design workflows."],
            ["Rugged or specialist tablet", "Built for particular field, business, or data-entry tasks."],
        ],
        [
            ["Study & reading", "Choose a comfortable display, sufficient battery, and support for your learning apps."],
            ["Drawing & notes", "Check stylus latency, pressure features, palm rejection, and app compatibility."],
            ["Travel & entertainment", "Balance weight and screen size with storage, battery, and connectivity."],
        ],
        [
            ["Operating system & apps", "Confirm the exact applications and accessories work with the device."],
            ["Display & pen", "Compare size, resolution, brightness, refresh, stylus support, and palm rejection."],
            ["Memory & storage", "Choose enough capacity for apps and offline files; check expansion options."],
            ["Connectivity", "Check Wi-Fi or cellular bands, ports, and external display support."],
            ["Battery & keyboard", "Assess expected use time and whether keyboard or pen is included or sold separately."],
            ["Updates & warranty", "Review software support and confirm warranty coverage for the exact model."],
        ],
        [
            ["Display and input", "Panel size, aspect ratio, stylus and keyboard support", "Shapes note-taking and creative workflows."],
            ["Performance", "Processor, memory, and app compatibility", "Determines responsiveness in your intended apps."],
            ["Storage", "Built-in capacity and expansion support", "Important for media, apps, and offline use."],
            ["Connectivity", "Wi-Fi/cellular, USB, and display output", "Must match networks and peripherals."],
        ],
        ["Protective case or keyboard case", "Stylus compatible with the exact tablet", "Screen protector and USB adapter as needed"],
        [
            ["Can a tablet replace a laptop?", "It depends on your applications, file workflow, keyboard needs, and multitasking. Test the required software first."],
            ["Is a stylus included?", "Inclusion varies by model and bundle. Confirm the exact package contents and compatible pen."],
            ["How much storage should I choose?", "Estimate app, document, and offline media use, then check whether the device supports expansion."],
        ]
    ),
    mobile: createGuide(
        "Mobile phone prices vary with processor, camera system, display, battery and charging, memory, storage, software support, and network compatibility. Compare the complete model and regional version, especially when checking warranty and supported bands.",
        [
            ["Everyday phone", "For communication and common apps; prioritize dependable software, battery life, and sufficient storage."],
            ["Mid-range phone", "Often balances camera, display, performance, and charging; compare the exact configuration."],
            ["Flagship or specialist", "For advanced cameras, gaming, or premium displays; weigh those features against price and update commitments."],
        ],
        [
            ["Android smartphone", "Broad choice of sizes, interfaces, and configurations."],
            ["iPhone", "Choose based on preferred iOS apps, ecosystem, and exact generation."],
            ["Feature phone", "Basic calling and messaging; verify network support and required functions."],
            ["Gaming or camera phone", "Specialized models whose key features should be compared against real usage."],
        ],
        [
            ["Everyday communication", "Prioritize network support, readable screen, battery, and reliable software."],
            ["Photography & video", "Compare camera sensors, stabilization, lens options, and storage for the footage you make."],
            ["Gaming & productivity", "Check processor, sustained performance, display response, memory, and battery."],
        ],
        [
            ["Exact model & network", "Check region, supported bands, SIM/eSIM, and carrier compatibility."],
            ["Display & build", "Compare size, brightness, refresh, durability, and handling."],
            ["Camera system", "Look at sensor and lens features, stabilization, and actual sample results rather than megapixels alone."],
            ["Battery & charging", "Check capacity, supported charging standards, charger inclusion, and replacement considerations."],
            ["RAM, storage & updates", "Choose suitable capacity and review the manufacturer's software-support policy."],
            ["Authenticity & warranty", "Verify model identifiers, included accessories, and written local warranty terms."],
        ],
        [
            ["Camera", "Sensor, lens options, stabilization, and video modes", "Camera count alone does not describe image quality."],
            ["Display", "Panel, brightness, resolution, refresh, and size", "Affects visibility, comfort, and battery consumption."],
            ["Performance", "Processor, RAM, storage, and thermal behavior", "Matters for demanding apps and gaming."],
            ["Power", "Battery, charging rate, and included adapter", "Compare realistic daily-use needs and charging compatibility."],
        ],
        ["Protective case compatible with the exact model", "Screen protector fitted to the screen shape", "Certified charger and cable supporting the phone's charging standard"],
        [
            ["How much phone storage do I need?", "Estimate apps, photos, and video, and check whether storage expansion is supported before choosing."],
            ["What does RAM do on a phone?", "RAM holds active apps and tasks; higher capacity can help multitasking but should be considered alongside software and processor."],
            ["How do I check a phone's warranty?", "Ask for written terms for the exact regional model, including who provides service and what proof of purchase is needed."],
        ]
    ),
    gadget: createGuide(
        "Gadgets cover products with very different jobs, from wearables to chargers and microphones. Start with the problem the device should solve, then check compatibility, power requirements, connectivity, privacy, and the exact model's supported features.",
        [
            ["Simple accessory", "For a single everyday task; confirm compatibility and included cables or adapters."],
            ["Connected gadget", "Compare app support, connection standards, battery, and privacy settings."],
            ["Specialist device", "Check the full specification and workflow fit, including accessories and support."],
        ],
        [
            ["Wearables", "Smartwatches and connected glasses for notifications or activity features."],
            ["Power & charging", "Power banks, chargers, and car chargers with different output standards."],
            ["Audio & recording", "Earbuds, microphones, and recorders for listening or capture."],
            ["Capture & convenience", "Gimbals, holders, and selfie accessories for specific devices and workflows."],
        ],
        [
            ["Travel", "Prioritize portability, battery, robust connectors, and compatibility with your devices."],
            ["Fitness & notifications", "Check phone compatibility, sensors, comfort, and app permissions."],
            ["Content capture", "Match microphone, gimbal, or recording features to the phone or camera you own."],
        ],
        [
            ["Compatibility", "Verify supported device models, operating systems, connectors, and protocols."],
            ["Power & safety", "Check input/output ratings, charging standards, and protection information."],
            ["Battery & portability", "Consider capacity, run time, charging time, weight, and airline restrictions where relevant."],
            ["Apps & privacy", "Review app requirements, permissions, data handling, and update support."],
            ["Included items", "Confirm cables, mounts, adapters, and required accessories are in the package."],
            ["Warranty & service", "Check written warranty and availability of replacement parts or support."],
        ],
        [
            ["Compatibility", "Supported devices, OS versions, and connection standards", "Prevents buying an accessory that cannot work with your setup."],
            ["Power", "Input/output, supported charging protocols, and capacity", "Determines safe operation and useful charging speed."],
            ["Connectivity", "Bluetooth/Wi-Fi version, range, and app support", "Affects reliability and feature availability."],
            ["Physical design", "Size, fit, mount, and materials", "Matters for comfort, travel, and safe use."],
        ],
        ["Device-specific cable or adapter", "Protective case or carrying pouch", "Mount or stand verified for the device's size and weight"],
        [
            ["How do I know if a gadget is compatible?", "Check the exact model list, connector, operating-system requirements, and wireless standards."],
            ["Is a higher-wattage charger always better?", "No. Confirm both the device and charger support the same charging standard and safe power profile."],
            ["What should I check for a wearable?", "Review phone compatibility, comfort, battery life, app permissions, and the functions you will use."],
        ]
    ),
    printer: createGuide(
        "Printer choice should follow what you print, how much you print, and whether you need color, scanning, labels, or specialized output. Compare the purchase cost with consumables, connectivity, supported media, and service availability.",
        [
            ["Occasional documents", "Consider a straightforward printer with supported connectivity and supplies that are readily available."],
            ["Regular home or office use", "Compare page yield, duplexing, paper capacity, and total cost of consumables."],
            ["Specialist production", "For labels, cards, or large-format output, verify media, dimensions, duty cycle, and software compatibility."],
        ],
        [
            ["Inkjet printer", "Useful for color and photo-oriented output; compare cartridge or tank costs."],
            ["Laser printer", "Often suited to regular document printing; check toner and drum arrangements."],
            ["Multifunction printer", "Combines printing with scanning or copying; review feeder and duplex features."],
            ["Label, card, or large-format printer", "Specialist devices that require compatible media and applications."],
        ],
        [
            ["Home & study", "Check simple setup, wireless printing, occasional-use behavior, and affordable supplies."],
            ["Small office", "Prioritize throughput, duplexing, paper handling, network support, and consumable cost."],
            ["Specialist labels or graphics", "Confirm media size, print technology, color accuracy, and the software workflow."],
        ],
        [
            ["Print volume & technology", "Estimate pages per month and compare ink, toner, or other consumable systems."],
            ["Output quality & speed", "Review resolution and speed for the documents or images you produce."],
            ["Paper & media support", "Check sizes, thickness, duplexing, trays, and specialist media compatibility."],
            ["Connectivity & software", "Confirm operating-system support, Wi-Fi/Ethernet/USB, mobile apps, and drivers."],
            ["Consumables availability", "Check genuine supply models, yield information, and local availability."],
            ["Maintenance & warranty", "Review printhead/drum care, service access, and written warranty conditions."],
        ],
        [
            ["Print technology", "Inkjet, laser, tank, or specialist process", "Affects output, maintenance, and consumables."],
            ["Running cost", "Supply yield, replacement parts, and expected volume", "Purchase price alone may not represent long-term cost."],
            ["Paper handling", "Media sizes, feeder, duplex, and tray capacity", "Determines fit for daily work."],
            ["Connectivity", "USB, Wi-Fi, Ethernet, mobile and OS support", "Must match users and network setup."],
        ],
        ["Correct paper or label stock", "Spare genuine ink, toner, or ribbon after confirming model", "USB or network cable if required by the setup"],
        [
            ["Which printer is cheapest to run?", "Compare expected volume, consumable yield and price, maintenance parts, and your mix of color and monochrome work."],
            ["Can I use third-party ink or toner?", "Compatibility and support vary. Check printer guidance and warranty terms before using alternatives."],
            ["What is a multifunction printer?", "It combines functions such as printing, scanning, and copying; check which features and feeder options you need."],
        ]
    ),
    camera: createGuide(
        "Camera prices reflect sensor size, lens system, autofocus, stabilization, video modes, and included accessories. Think about what you photograph and the lenses you may need; the camera body is only one part of the long-term system cost.",
        [
            ["Learning & casual", "A compact or entry interchangeable-lens setup can cover everyday photography; consider ease of use and lens options."],
            ["Enthusiast", "Compare autofocus, sensor behavior, controls, stabilization, and the cost of suitable lenses."],
            ["Professional workflow", "Assess reliability, supported codecs and media, backup options, service, and complete lens requirements."],
        ],
        [
            ["DSLR", "Optical-viewfinder interchangeable-lens systems with established lens options."],
            ["Mirrorless", "Electronic-viewfinder systems with interchangeable lenses and varying video features."],
            ["Compact, action, or drone camera", "Portable and task-focused cameras whose durability, stabilization, and control differ."],
            ["Video, cinema, or webcam", "Devices designed around recording, conferencing, or production workflows."],
        ],
        [
            ["Photography", "Prioritize sensor, lens choice, autofocus behavior, and ergonomics."],
            ["Vlogging & travel", "Consider stabilization, weight, recording time, audio input, and lens or mount options."],
            ["Studio & commercial", "Check lighting workflow, tethering, color, lens availability, and backup or service needs."],
        ],
        [
            ["Sensor & resolution", "Compare sensor size and real output needs; megapixel count alone is not image quality."],
            ["Lens mount & ecosystem", "Confirm included lens and the cost and availability of lenses for future use."],
            ["Autofocus & stabilization", "Assess subject tracking, low-light behavior, and stabilization for your shooting style."],
            ["Video & audio", "Check resolution, frame rates, recording limits, codecs, microphone input, and heat behavior."],
            ["Media & battery", "Verify card type, capacity, battery availability, and expected recording time."],
            ["Condition & warranty", "For used or imported products, verify condition, serial/model details, and written local coverage."],
        ],
        [
            ["Sensor", "Size, resolution, and low-light behavior", "Affects image detail and shooting flexibility."],
            ["Lens system", "Mount, focal lengths, aperture, and stabilization", "Shapes image quality and the system's future cost."],
            ["Autofocus", "Subject detection, tracking, and focus modes", "Important for moving subjects and video."],
            ["Video", "Frame rates, codecs, recording limits, and audio", "Must fit editing and delivery workflow."],
        ],
        ["Memory cards with supported speed and capacity", "Spare battery and charger for the exact model", "Lens protection, bag, tripod, or microphone as appropriate"],
        [
            ["Do megapixels matter most?", "No. Sensor, lens quality, focus, exposure, and intended output all matter; choose resolution for your crop and print needs."],
            ["Should a beginner buy DSLR or mirrorless?", "Compare handling, viewfinder, lens options, availability, and total kit cost; both can suit beginners."],
            ["What should I check in a camera bundle?", "Confirm exact body and lens models, battery, charger, accessories, warranty, and whether items are new or used."],
        ]
    ),
    security: createGuide(
        "Security products need to fit the site, lighting, network, recording, and access-control requirements. Plan coverage and storage before selecting equipment, and consider privacy, power resilience, and how the system will be maintained.",
        [
            ["Single location", "A small system may cover a limited area; map blind spots and power/network access first."],
            ["Multi-camera site", "Compare camera count, recorder channels, storage retention, and remote access requirements."],
            ["Business or access control", "Plan integration, user permissions, backup, installation, and ongoing support as a complete solution."],
        ],
        [
            ["IP camera system", "Network-connected cameras with resolution and storage options to match the site."],
            ["Recorder-based system", "NVR/DVR and camera combinations that must be compatible."],
            ["Access & attendance", "Devices for controlled entry or time records with defined user and data workflows."],
            ["Standalone home security", "Sensors, alarms, or cameras for a limited property setup."],
        ],
        [
            ["Home entrance", "Prioritize clear identification, night performance, notification behavior, and privacy."],
            ["Shop or office", "Plan coverage, retention, authorized viewing, and network resilience."],
            ["Access management", "Check user capacity, authentication methods, logs, integration, and backup procedure."],
        ],
        [
            ["Coverage & image detail", "Plan camera positions, field of view, lighting, and the detail required at each distance."],
            ["Recorder & storage", "Calculate channels and retention needs; understand overwrite, export, and backup behavior."],
            ["Network & remote access", "Check bandwidth, PoE, secure configuration, updates, and authorized remote access."],
            ["Power & environment", "Verify power, weather rating, temperature, mounting, and backup requirements."],
            ["Privacy & retention", "Set appropriate access, retention, signage, and data handling for your use and local rules."],
            ["Installation & service", "Clarify compatibility, configuration, updates, and written warranty for every system part."],
        ],
        [
            ["Camera", "Resolution, lens, field of view, night mode, and weather rating", "Must suit scene size and conditions."],
            ["Recorder", "Channels, codec, drive bays, and retention", "Controls how much footage can be stored and reviewed."],
            ["Network", "PoE, bandwidth, remote access, and security settings", "Affects reliability and exposure to unauthorized access."],
            ["Access control", "Credential type, user capacity, logs, and integrations", "Must match the site's operational process."],
        ],
        ["UPS for recorder and network hardware", "Suitable network cabling and mounts", "Storage drives explicitly compatible with recorder"],
        [
            ["How long can a security system retain footage?", "It depends on camera count, settings, activity, compression, and drive capacity; calculate using the actual configuration."],
            ["Can cameras from different brands work together?", "Compatibility varies by protocol, firmware, recorder, and features. Verify exact models before purchasing."],
            ["What should I consider for remote viewing?", "Secure account setup, strong unique credentials, updates, network configuration, and authorized access are essential."],
        ]
    ),
    network: createGuide(
        "Network equipment should match internet service, client count, building layout, required throughput, and security needs. Check standards and port speeds end to end; a fast router cannot overcome a slow link or weak coverage design.",
        [
            ["Small home setup", "Prioritize coverage and compatibility with the internet connection and number of devices."],
            ["Busy home or small office", "Compare Wi-Fi capacity, wired ports, mesh or access-point options, and management features."],
            ["Business or fiber deployment", "Plan VLANs, capacity, redundancy, security, and compatibility across routers, switches, and optical equipment."],
        ],
        [
            ["Router or mesh system", "Routes internet traffic and extends wireless coverage across a space."],
            ["Access point & extender", "Adds coverage; verify whether wired backhaul or roaming is supported."],
            ["Switch & adapters", "Adds wired ports or network interfaces at supported speeds."],
            ["Fiber terminal & modem", "Must match the service provider, optical standards, and provisioning requirements."],
        ],
        [
            ["Home Wi-Fi", "Map weak areas, device count, internet speed, and wired backhaul opportunities."],
            ["Office connectivity", "Consider managed features, segmentation, port capacity, and security updates."],
            ["Fiber access", "Confirm provider approval, optical compatibility, and provisioning before buying terminals."],
        ],
        [
            ["Service & standards", "Match WAN type, ISP requirements, Wi-Fi generation, and client capabilities."],
            ["Coverage & capacity", "Consider building materials, floors, client count, and access-point placement."],
            ["Ports & throughput", "Check WAN/LAN speed, PoE budget, switching capacity, and cable category."],
            ["Security & updates", "Review firmware support, encryption, guest networks, and administration controls."],
            ["Compatibility", "Confirm mesh, access point, fiber, and management interoperability."],
            ["Power & environment", "Plan PoE, UPS, ventilation, mounting, and cable runs."],
        ],
        [
            ["Wireless", "Supported bands, channel widths, spatial streams, and client support", "Real performance depends on clients and environment."],
            ["Wired switching", "Port speed, PoE budget, VLAN and management features", "Must support attached devices and topology."],
            ["Fiber access", "Optical standard, connector, wavelength, and provider provisioning", "Incorrect terminals may not register with the ISP."],
            ["Security", "Firmware support, encryption, and update process", "Protects the network over the product lifetime."],
        ],
        ["Cat-rated network cable of appropriate length", "UPS for router, ONU, and switches", "Rack, patch panel, or access-point mount as needed"],
        [
            ["Will a faster router increase my internet speed?", "Not beyond the service plan and connection limits; it can improve local Wi-Fi capacity or coverage when those are bottlenecks."],
            ["Should I use a Wi-Fi extender or mesh?", "Choose based on layout, backhaul, roaming needs, and placement; wired access points often provide predictable performance."],
            ["Can I use any ONU with fiber internet?", "No. The ISP may require particular optical standards, serial registration, or provisioning."],
        ]
    ),
    audio: createGuide(
        "Audio equipment should be selected for the room, audience, source devices, and listening or recording task. Compare power ratings with speaker sensitivity and placement, and check connectivity, microphone needs, battery life, and control options.",
        [
            ["Personal listening", "Choose comfortable fit, compatible connection, and controls suited to everyday use."],
            ["Room or home audio", "Match speakers and amplifier to room size, sources, placement, and listening preference."],
            ["Venue or production", "Plan coverage, power, microphone inputs, mixing, monitoring, and transport as a complete system."],
        ],
        [
            ["Headphones & earphones", "Personal listening devices with different fit and isolation styles."],
            ["Speakers & home theatre", "Systems for stereo or surround listening and media playback."],
            ["PA, amplifier & megaphone", "Equipment for public address or larger spaces; check coverage and rated power."],
            ["Microphones & recorders", "Capture tools whose pickup pattern and connection must match the use."],
        ],
        [
            ["Calls & commuting", "Prioritize fit, microphone clarity, noise handling, battery, and device compatibility."],
            ["Music & home cinema", "Compare source support, room coverage, speaker placement, and bass management."],
            ["Events & public address", "Estimate audience and space, then plan speakers, microphones, mixer, power, and feedback control."],
        ],
        [
            ["Room, coverage & output", "Use manufacturer ratings as a guide and consider room size, placement, and environment."],
            ["Source & connectivity", "Check Bluetooth codecs, wired inputs, streaming support, and device compatibility."],
            ["Microphone & controls", "Confirm input count, connector, pickup pattern, mixer, and feedback controls."],
            ["Power & battery", "Check continuous power, charging, battery run time, and safe ventilation."],
            ["Durability & transport", "Consider build, weather protection, handles, and frequent setup needs."],
            ["Warranty & service", "Verify written terms, included accessories, and service support for the model."],
        ],
        [
            ["Output and coverage", "Rated power, speaker sensitivity, dispersion, and space", "Power alone does not predict usable loudness."],
            ["Connection", "Bluetooth, wired inputs, codecs, and control", "Must match sources and intended placement."],
            ["Microphone", "Type, pickup pattern, connectors, and wireless bands", "Affects voice clarity and compatibility."],
            ["Portable use", "Battery, charging, weight, and controls", "Determines suitability away from mains power."],
        ],
        ["Stands or mounts rated for the equipment", "Correct microphone and speaker cables", "Protective case and spare batteries where applicable"],
        [
            ["How much wattage do I need for a speaker or megaphone?", "Consider venue size, audience, speaker sensitivity, and conditions; compare rated output and coverage, not wattage alone."],
            ["Are Bluetooth headphones compatible with every phone?", "Most support standard Bluetooth audio, but codecs, controls, and multipoint features vary."],
            ["What should I check in a PA system?", "Plan coverage, speaker placement, mixer inputs, microphones, feedback, power, and transport."],
        ]
    ),
    office: createGuide(
        "Office equipment ranges from scanners and projectors to POS, conferencing, and document-handling systems. Define the workflow and expected daily volume first, then check software compatibility, consumables, installation, training, and service requirements.",
        [
            ["Individual use", "Choose a compact device with straightforward setup and functions suited to occasional work."],
            ["Small team", "Compare duty cycle, shared connectivity, capacity, security, and consumable costs."],
            ["Business workflow", "Plan throughput, integration, access control, installation, training, and service as part of the purchase."],
        ],
        [
            ["Document workflow", "Scanners, copiers, laminators, and binding equipment for paper handling."],
            ["Presentation & meeting", "Projectors, screens, conference systems, and presenters."],
            ["Retail operations", "POS equipment, money counters, and related peripherals."],
            ["Workplace safety & communication", "Intercom, lockers, and specialized office devices."],
        ],
        [
            ["Meetings & classrooms", "Match projection or conferencing to room size, lighting, and participant layout."],
            ["Retail & administration", "Check POS/software compatibility, transaction workflow, and peripherals."],
            ["Document processing", "Estimate daily volume, paper sizes, finishing needs, and storage."],
        ],
        [
            ["Workflow & volume", "Estimate users, daily duty, media sizes, and peak workload."],
            ["Software & integration", "Confirm OS, drivers, APIs, POS or office software, and security requirements."],
            ["Installation & space", "Measure access, power, network, ventilation, mounting, and delivery route."],
            ["Supplies & operating cost", "Check consumables, replacement parts, maintenance, and availability."],
            ["Training & security", "Plan user permissions, data handling, and operator training."],
            ["Service & warranty", "Clarify installation scope, response, maintenance, and written warranty terms."],
        ],
        [
            ["Capacity", "Duty cycle, input trays, scan speed, or throughput", "Avoids bottlenecks during busy periods."],
            ["Integration", "Drivers, interfaces, network and software support", "Determines whether it fits the existing workflow."],
            ["Operating cost", "Consumables, maintenance, energy, and service", "Affects total cost over time."],
            ["Installation", "Space, power, network, mounting, and setup", "Prevents deployment surprises."],
        ],
        ["Compatible paper and consumables", "UPS or surge protection for sensitive equipment", "Network cables or mounting accessories as specified"],
        [
            ["What should an office compare besides price?", "Check throughput, consumables, software compatibility, installation needs, security, and support."],
            ["Does a projector need a special screen?", "The room and lighting matter. A suitable screen can improve viewing, but check size, gain, mounting, and projector throw."],
            ["How do I choose a POS device?", "Confirm compatibility with your POS software, payment workflow, peripherals, connectivity, and local service."],
        ]
    ),
    accessories: createGuide(
        "Accessories need to match the exact device, connector, power standard, and intended setup. Check compatibility carefully: similar-looking cables, chargers, hubs, and mounts may support different features or loads.",
        [
            ["Basic replacement", "Confirm the connector, dimensions, and supported specifications before replacing an accessory."],
            ["Multi-device setup", "Compare standards, ports, power delivery, and the number of devices used at once."],
            ["Specialist accessory", "Check exact-model compatibility, rated load, safety information, and installation needs."],
        ],
        [
            ["Power accessories", "Chargers, power strips, and banks with specified input and output ratings."],
            ["Connectivity", "Cables, converters, hubs, and adapters supporting different protocols."],
            ["Protection & carrying", "Cases, bags, stands, and screen-care products sized for devices."],
            ["Mounts & input", "Holders, digital pens, signature pads, and other workflow-specific accessories."],
        ],
        [
            ["Travel", "Prioritize compact size, durable cables, and suitable power compatibility."],
            ["Desk setup", "Check hub bandwidth, monitor support, charging, and cable reach."],
            ["Protection", "Match case, bag, or mount dimensions and protection to the device and environment."],
        ],
        [
            ["Exact compatibility", "Check model, connector shape, supported protocol, and device requirements."],
            ["Power ratings", "Verify voltage, current, wattage, and supported charging or protection standards."],
            ["Data & display support", "A connector may fit while lacking the required data rate, video mode, or resolution."],
            ["Fit & load", "Check dimensions, mounting pattern, weight rating, and ventilation."],
            ["Materials & safety", "Review insulation, certification markings, load limits, and intended environment."],
            ["Returns & warranty", "Confirm compatibility return conditions and written coverage."],
        ],
        [
            ["Connector", "Physical type and supported protocol", "Matching shape alone does not ensure feature support."],
            ["Power", "Input/output ratings and charging standard", "Must be suitable for the connected device."],
            ["Data & video", "Bandwidth, resolution, refresh, and transfer rate", "Important for hubs, cables, and converters."],
            ["Physical fit", "Dimensions, weight, and device generation", "Ensures cases and mounts work safely."],
        ],
        ["Cable labels to identify power and data capabilities", "Protective pouch for frequently carried accessories", "Adapter verified for exact devices and standards"],
        [
            ["Why does an accessory fit but not work?", "The connector may be physically compatible but lack the protocol, power, data rate, or device support required."],
            ["How do I choose a charger?", "Match the device's voltage and charging standard, then check the charger and cable ratings."],
            ["Can a USB-C hub support every monitor?", "No. Video output depends on the host device, hub protocol, cable, and supported resolution and refresh."],
        ]
    ),
    software: createGuide(
        "Software purchasing should start with the exact task, operating system, number of users, and licensing model. Confirm whether the product is a subscription or perpetual license, how activation works, and what updates or support are included.",
        [
            ["Single user", "Check whether one device or one person is covered and how activation or transfer works."],
            ["Small team", "Compare seat counts, administration, collaboration, and renewal obligations."],
            ["Business or specialist", "Verify deployment, integration, compliance needs, support, and total license cost with the vendor."],
        ],
        [
            ["Security software", "Protection tools whose supported OS, renewal, and device count should be checked."],
            ["Office & productivity", "Applications for documents, spreadsheets, communication, and collaboration."],
            ["Operating system & database", "Platform software that must match hardware and application requirements."],
            ["Creative & engineering", "Specialist tools with specific hardware, file, and licensing requirements."],
        ],
        [
            ["Personal productivity", "Match included applications, device count, cloud needs, and renewal terms."],
            ["Design or engineering", "Check file compatibility, hardware prerequisites, plug-ins, and version requirements."],
            ["Business deployment", "Plan seat management, installation, data migration, and support."],
        ],
        [
            ["License type & scope", "Check named-user or device licensing, region, duration, and transfer terms."],
            ["System requirements", "Verify OS version, memory, storage, processor, and hardware dependencies."],
            ["Activation & authenticity", "Understand delivery method, activation process, and proof of license."],
            ["Updates & renewal", "Check what updates are included, renewal price basis, and cancellation terms."],
            ["Privacy & data", "Review cloud storage, telemetry, account needs, and data-handling choices."],
            ["Support & compatibility", "Confirm language, integrations, file formats, support channel, and vendor documentation."],
        ],
        [
            ["License", "User/device count, term, transfer, and region", "Defines legal use and ongoing cost."],
            ["Compatibility", "OS, hardware, formats, and integrations", "Prevents deployment problems."],
            ["Maintenance", "Updates, renewal, and support scope", "Affects security and long-term usability."],
            ["Deployment", "Activation, admin controls, and offline needs", "Must fit the user's environment."],
        ],
        ["Backup storage for important files", "Compatible input or security devices when required", "Training or migration assistance where offered"],
        [
            ["How can I verify a software license?", "Ask for clear license scope, seller documentation, activation steps, and the vendor's verification process."],
            ["Does a one-time license include future versions?", "Not necessarily. Check the exact terms for updates, upgrades, maintenance, and support."],
            ["What should a business check before buying?", "Confirm user count, deployment rights, data handling, renewals, administration, and vendor support."],
        ]
    ),
    appliances: createGuide(
        "Home appliance selection depends on household needs, room or kitchen dimensions, capacity, energy use, installation, and after-sales service. Measure the space and confirm utility requirements before comparing models or listed prices.",
        [
            ["Essential household use", "Choose suitable capacity and core functions for your household; verify installation and delivery requirements."],
            ["Frequent use", "Compare energy use, controls, noise, maintenance, and capacity against daily routines."],
            ["Feature-rich or large capacity", "Consider whether additional functions are useful and confirm space, power, water, and service needs."],
        ],
        [
            ["Cooling & refrigeration", "Refrigerators and air conditioners sized for the room or household."],
            ["Kitchen appliances", "Cooking and food-preparation devices with capacity and power requirements."],
            ["Air & water care", "Fans, air-management, and water-treatment equipment matched to conditions."],
            ["Personal & home care", "Appliances for grooming, cleaning, and common household tasks."],
        ],
        [
            ["Family household", "Prioritize capacity, reliability, safety, energy use, and available service."],
            ["Small apartment", "Measure footprint, ventilation, noise, and electrical capacity before choosing."],
            ["Climate-sensitive use", "Match cooling or air equipment to room size, insulation, humidity, and operating conditions."],
        ],
        [
            ["Capacity & dimensions", "Measure installation space, door clearance, ventilation, and household demand."],
            ["Power & utilities", "Check voltage, current, earthing, water supply, drainage, and dedicated circuit needs."],
            ["Efficiency & operation", "Compare energy labels where available, expected run time, noise, and maintenance."],
            ["Features & controls", "Prioritize functions you will use and confirm control language and ease of operation."],
            ["Installation & delivery", "Clarify delivery access, installation, fittings, and disposal responsibilities."],
            ["Warranty & service", "Check written coverage, service availability, and which parts or labor are included."],
        ],
        [
            ["Capacity", "Volume, room coverage, or rated load", "Must fit household demand and physical space."],
            ["Energy", "Rated consumption and operating mode", "Frequent-use appliances can contribute meaningfully to running cost."],
            ["Installation", "Dimensions, ventilation, utility connection, and clearance", "A good product still needs a suitable installation."],
            ["Service", "Warranty, parts, and local service process", "Important for long-term ownership."],
        ],
        ["Voltage stabilizer or surge protection if recommended by manufacturer", "Correct installation fittings and hoses", "Cleaning or maintenance accessories specified for the model"],
        [
            ["How do I choose appliance capacity?", "Use household size, room dimensions, usage patterns, and the manufacturer's sizing guidance."],
            ["Does the seller price include installation?", "Installation scope varies. Confirm delivery, mounting, fittings, and labor in writing before purchase."],
            ["What warranty details should I review?", "Check duration by component, service process, exclusions, proof requirements, and whether installation affects coverage."],
        ]
    ),
    megaphone: createGuide(
        "Megaphone and public address equipment selection depends on venue size, audience, power requirements, acoustic needs, and local regulations. Match coverage, rated power, and speaker placement to your environment; check battery life, connectivity, and transportability for mobile use.",
        [
            ["Small venues", "For classrooms, offices, or small gathering spaces; prioritize clarity, compact size, and adequate volume without excessive battery use."],
            ["Outdoor or large events", "Select a PA system with sufficient coverage, speaker placement, and power handling; plan microphone inputs and feedback control."],
            ["Community & travel", "Check battery capacity, weight, handles, and weather protection for frequent transport and setup."],
        ],
        [
            ["Portable megaphone", "Compact handheld models for short-range announcements and mobility; verify power and battery life for your needs."],
            ["PA system or amp", "Powered or rechargeable units for longer-range coverage; check microphone input count, mixer, and feedback controls."],
        ],
        [
            ["Messages & announcements", "Focus on clear speech, simple messaging, and consistent volume in noisy spaces."],
            ["Community & events", "Estimate audience and space, then plan speakers, microphones, power, and feedback control."],
            ["Travel & transport", "Prioritize portability, battery, robust connectors, and weather protection for mobile use."],
        ],
        [
            ["Output power & coverage", "Compare rated power, speaker sensitivity, and space to choose an appropriately loud system."],
            ["Microphones & connections", "Confirm connector type, pickup pattern, and input count for your sources."],
            ["Power & battery", "Check charging, run time, and ventilation for uninterrupted use."],
            ["Transport & setup", "Verify handles, carrying case, and quick set-up for events."],
        ],
        [null, null, null],
        [
            ["How far can a megaphone carry your voice?", "Coverage depends on power, speaker sensitivity, placement, and acoustics; choose power for the space you need."],
            ["Do I need a PA system for indoor events?", "Plan audience size and acoustic behavior; PA is for larger or echo-prone spaces."],
            ["What power or battery should I look for?", "Match battery run time to event length and consider charging, ventilation, and weight."],
        ]
    ),
}
export const categoryRootFamilies = {
    laptop: "laptop",
    "pc-and-server": "desktop",
    gaming: "gaming",
    monitor: "monitor",
    tv: "television",
    television: "television",
    tablet: "tablet",
    "mobile-phone": "mobile",
    gadget: "gadget",
    printer: "printer",
    camera: "camera",
    security: "security",
    network: "network",
    sound: "audio",
    "office-items": "office",
    accessories: "accessories",
    software: "software",
    appliances: "appliances",
};

export const categorySpecificFamilies = {
    server: "server",
    "server-component": "server",
    "server-components": "server",
    "desktop-pc": "desktop",
    "desktop-component": "desktop",
    "gaming-laptop": "gaming",
    "gaming-desktop-pc": "desktop",
    "gaming-monitor": "monitor",
    "smart-tv": "television",
    "all-tablet": "tablet",
    "regular-tablet": "tablet",
    "graphics-tablet": "tablet",
    "all-mobile-phone": "mobile",
    "smart-phone": "mobile",
    "feature-phone": "mobile",
    "all-camera": "camera",
    "dslr-camera": "camera",
    "mirrorless-camera": "camera",
    "video-camera": "camera",
    webcam: "camera",
    drone: "camera",
    "network-router": "network",
    "access-point": "network",
    "network-switch": "network",
    "security-system": "security",
    "security-camera-panel": "security",
    megaphone: "megaphone",
    "pa-system": "audio",
    speaker: "audio",
    headphone: "audio",
    "document-printer": "printer",
    "label-printer": "printer",
    "pos-printer": "printer",
};

export const getGuideProfile = (key) => categoryGuides[key] || null;
